use crate::bm25::text_to_sparse_vector;
use crate::config::Settings;
use crate::error::{RagError, RagResult};
use qdrant_client::qdrant::{
    Condition, CreateCollectionBuilder, DeletePointsBuilder, Distance, Filter, Fusion, Modifier,
    NamedVectors, PointStruct, PrefetchQueryBuilder, QueryPointsBuilder,
    SparseIndexConfigBuilder, SparseVectorParamsBuilder, SparseVectorsConfigBuilder,
    UpsertPointsBuilder, Vector, VectorInput, VectorParamsBuilder, VectorsConfigBuilder,
};
use qdrant_client::{Payload, Qdrant};
use serde_json::json;
use std::collections::HashMap;
use uuid::Uuid;

pub const DENSE_VECTOR_NAME: &str = "dense";
pub const BM25_VECTOR_NAME: &str = "bm25";

#[derive(Debug, Clone)]
pub struct SearchHit {
    pub chunk_id: String,
    pub document_id: String,
    pub page_number: Option<i64>,
    pub filename: Option<String>,
    pub section_id: Option<String>,
    pub paragraph_index: Option<i64>,
    pub section_title: Option<String>,
    pub text: String,
    pub score: f32,
    pub metadata: HashMap<String, serde_json::Value>,
}

pub struct QdrantService {
    client: Qdrant,
    settings: Settings,
    url: String,
}

impl QdrantService {
    pub fn new(settings: Settings) -> RagResult<Self> {
        let url = normalize_qdrant_url(&settings.qdrant_url);
        let client = Qdrant::from_url(&url)
            .timeout(std::time::Duration::from_secs(settings.qdrant_timeout_secs))
            .build()
            .map_err(|e| RagError::msg(format!("qdrant client: {e}")))?;
        Ok(Self {
            client,
            settings,
            url,
        })
    }

    pub async fn ping(&self) -> RagResult<()> {
        self.client
            .list_collections()
            .await
            .map_err(|e| RagError::External(format!("Qdrant unreachable at {}: {e}", self.url)))?;
        Ok(())
    }

    pub fn collection_name(&self, group_id: &str) -> String {
        format!("{}_{}", self.settings.qdrant_collection_prefix, group_id)
    }

    async fn collection_exists(&self, name: &str) -> RagResult<bool> {
        let cols = self
            .client
            .list_collections()
            .await
            .map_err(|e| RagError::msg(e.to_string()))?;
        Ok(cols.collections.iter().any(|c| c.name == name))
    }

    pub async fn ensure_collection(&self, group_id: &str) -> RagResult<()> {
        let name = self.collection_name(group_id);
        if self.collection_exists(&name).await? {
            return Ok(());
        }

        let mut vectors = VectorsConfigBuilder::default();
        vectors.add_named_vector_params(
            DENSE_VECTOR_NAME,
            VectorParamsBuilder::new(self.settings.vector_dimension as u64, Distance::Cosine),
        );

        let mut sparse = SparseVectorsConfigBuilder::default();
        sparse.add_named_vector_params(
            BM25_VECTOR_NAME,
            SparseVectorParamsBuilder::default()
                .modifier(Modifier::Idf)
                .index(SparseIndexConfigBuilder::default()),
        );

        self.client
            .create_collection(
                CreateCollectionBuilder::new(name)
                    .vectors_config(vectors)
                    .sparse_vectors_config(sparse),
            )
            .await
            .map_err(|e| RagError::msg(format!("create collection: {e}")))?;
        Ok(())
    }

    fn point_id(document_id: &str, page_number: i64, chunk_id: Option<&str>) -> String {
        if let Some(cid) = chunk_id {
            Uuid::new_v5(&Uuid::NAMESPACE_DNS, cid.as_bytes()).to_string()
        } else {
            Uuid::new_v5(
                &Uuid::NAMESPACE_DNS,
                format!("{document_id}:{page_number}").as_bytes(),
            )
            .to_string()
        }
    }

    fn named_vectors(dense: Vec<f32>, text: &str) -> NamedVectors {
        let sparse = text_to_sparse_vector(text);
        NamedVectors::default()
            .add_vector(DENSE_VECTOR_NAME, dense)
            .add_vector(
                BM25_VECTOR_NAME,
                Vector::new_sparse(sparse.indices, sparse.values),
            )
    }

    pub async fn upsert_chunk(
        &self,
        group_id: &str,
        document_id: &str,
        page_number: i64,
        text: &str,
        vector: Vec<f32>,
        chunk_id: Option<String>,
        filename: Option<String>,
        metadata: Option<HashMap<String, serde_json::Value>>,
    ) -> RagResult<String> {
        if vector.len() != self.settings.vector_dimension {
            return Err(RagError::BadRequest(format!(
                "vector dim {} != {}",
                vector.len(),
                self.settings.vector_dimension
            )));
        }
        self.ensure_collection(group_id).await?;
        let name = self.collection_name(group_id);
        let resolved = chunk_id
            .clone()
            .unwrap_or_else(|| format!("{document_id}:{page_number}"));
        let id = Self::point_id(document_id, page_number, Some(&resolved));

        let mut payload_json = json!({
            "chunk_id": resolved,
            "document_id": document_id,
            "page_number": page_number,
            "text": text,
        });
        if let Some(f) = filename {
            payload_json["filename"] = json!(f);
        }
        if let Some(meta) = metadata {
            for (k, v) in meta {
                payload_json[k] = v;
            }
        }
        let payload = Payload::try_from(payload_json)
            .map_err(|e| RagError::msg(format!("payload: {e}")))?;

        let point = PointStruct::new(id, Self::named_vectors(vector, text), payload);
        self.client
            .upsert_points(UpsertPointsBuilder::new(name, vec![point]))
            .await
            .map_err(|e| RagError::msg(format!("upsert: {e}")))?;
        Ok(resolved)
    }

    pub async fn upsert_batch(
        &self,
        group_id: &str,
        document_id: &str,
        filename: Option<String>,
        chunks: Vec<BatchChunk>,
    ) -> RagResult<(usize, Vec<String>)> {
        self.ensure_collection(group_id).await?;
        let name = self.collection_name(group_id);
        let mut points = Vec::with_capacity(chunks.len());
        let mut ids = Vec::with_capacity(chunks.len());
        for chunk in chunks {
            if chunk.vector.len() != self.settings.vector_dimension {
                return Err(RagError::BadRequest(format!(
                    "vector dim {} != {}",
                    chunk.vector.len(),
                    self.settings.vector_dimension
                )));
            }
            let resolved = chunk
                .chunk_id
                .clone()
                .unwrap_or_else(|| format!("{}:{}", document_id, chunk.page_number));
            let id = Self::point_id(document_id, chunk.page_number, Some(&resolved));
            let mut payload_json = json!({
                "chunk_id": resolved,
                "document_id": document_id,
                "page_number": chunk.page_number,
                "text": chunk.text,
            });
            if let Some(ref f) = filename {
                payload_json["filename"] = json!(f);
            }
            let payload = Payload::try_from(payload_json)
                .map_err(|e| RagError::msg(format!("payload: {e}")))?;
            points.push(PointStruct::new(
                id,
                Self::named_vectors(chunk.vector, &chunk.text),
                payload,
            ));
            ids.push(resolved);
        }
        if !points.is_empty() {
            self.client
                .upsert_points(UpsertPointsBuilder::new(name, points))
                .await
                .map_err(|e| RagError::msg(format!("batch upsert: {e}")))?;
        }
        Ok((ids.len(), ids))
    }

    pub async fn delete_document(&self, group_id: &str, document_id: &str) -> RagResult<u64> {
        let name = self.collection_name(group_id);
        if !self.collection_exists(&name).await? {
            return Ok(0);
        }
        let filter = Filter::all([Condition::matches("document_id", document_id.to_string())]);
        self.client
            .delete_points(DeletePointsBuilder::new(name).points(filter))
            .await
            .map_err(|e| RagError::msg(format!("delete: {e}")))?;
        Ok(1)
    }

    pub async fn hybrid_search(
        &self,
        group_id: &str,
        dense: Vec<f32>,
        query_text: &str,
        top_k: usize,
        document_id: Option<&str>,
        document_ids: Option<&[String]>,
    ) -> RagResult<Vec<SearchHit>> {
        let name = self.collection_name(group_id);
        if !self.collection_exists(&name).await? {
            return Ok(Vec::new());
        }
        let filter = document_filter(document_id, document_ids);
        let sparse = text_to_sparse_vector(query_text);

        let mut builder = QueryPointsBuilder::new(name)
            .limit(top_k as u64)
            .with_payload(true)
            .add_prefetch(
                PrefetchQueryBuilder::default()
                    .query(VectorInput::new_dense(dense))
                    .using(DENSE_VECTOR_NAME)
                    .limit(top_k as u64),
            );

        if !sparse.indices.is_empty() {
            builder = builder
                .add_prefetch(
                    PrefetchQueryBuilder::default()
                        .query(VectorInput::new_sparse(sparse.indices, sparse.values))
                        .using(BM25_VECTOR_NAME)
                        .limit(top_k as u64),
                )
                .query(Fusion::Rrf);
        }

        if let Some(f) = filter {
            builder = builder.filter(f);
        }

        let res = self
            .client
            .query(builder)
            .await
            .map_err(|e| RagError::msg(format!("query: {e}")))?;

        Ok(res.result.into_iter().map(point_to_hit).collect())
    }

    pub async fn dense_search(
        &self,
        group_id: &str,
        dense: Vec<f32>,
        top_k: usize,
        document_id: Option<&str>,
        document_ids: Option<&[String]>,
    ) -> RagResult<Vec<SearchHit>> {
        let name = self.collection_name(group_id);
        if !self.collection_exists(&name).await? {
            return Ok(Vec::new());
        }
        let filter = document_filter(document_id, document_ids);
        let mut builder = QueryPointsBuilder::new(name)
            .query(VectorInput::new_dense(dense))
            .using(DENSE_VECTOR_NAME)
            .limit(top_k as u64)
            .with_payload(true);
        if let Some(f) = filter {
            builder = builder.filter(f);
        }
        let res = self
            .client
            .query(builder)
            .await
            .map_err(|e| RagError::msg(format!("dense search: {e}")))?;
        Ok(res.result.into_iter().map(point_to_hit).collect())
    }
}

#[derive(Debug, Clone)]
pub struct BatchChunk {
    pub chunk_id: Option<String>,
    pub page_number: i64,
    pub text: String,
    pub vector: Vec<f32>,
}

fn document_filter(
    document_id: Option<&str>,
    document_ids: Option<&[String]>,
) -> Option<Filter> {
    if let Some(ids) = document_ids {
        if !ids.is_empty() {
            return Some(Filter::all([Condition::matches(
                "document_id",
                ids.to_vec(),
            )]));
        }
    }
    if let Some(id) = document_id {
        return Some(Filter::all([Condition::matches(
            "document_id",
            id.to_string(),
        )]));
    }
    None
}

fn point_to_hit(point: qdrant_client::qdrant::ScoredPoint) -> SearchHit {
    let payload = point.payload;
    let get_str = |k: &str| {
        payload
            .get(k)
            .and_then(|v| v.as_str().map(|s| s.to_string()))
    };
    let get_i64 = |k: &str| payload.get(k).and_then(|v| v.as_integer());
    let text = get_str("text")
        .or_else(|| get_str("content"))
        .unwrap_or_default();
    let reserved = [
        "chunk_id",
        "document_id",
        "page_number",
        "filename",
        "section_id",
        "paragraph_index",
        "section_title",
        "text",
        "content",
    ];
    let mut metadata = HashMap::new();
    for (k, v) in &payload {
        if !reserved.contains(&k.as_str()) {
            metadata.insert(k.clone(), v.clone().into_json());
        }
    }
    SearchHit {
        chunk_id: get_str("chunk_id").unwrap_or_else(|| format!("{:?}", point.id)),
        document_id: get_str("document_id").unwrap_or_default(),
        page_number: get_i64("page_number"),
        filename: get_str("filename"),
        section_id: get_str("section_id"),
        paragraph_index: get_i64("paragraph_index"),
        section_title: get_str("section_title"),
        text,
        score: point.score,
        metadata,
    }
}

fn normalize_qdrant_url(url: &str) -> String {
    let trimmed = url.trim().trim_end_matches('/');
    let mut out = if trimmed.contains("localhost") {
        trimmed.replace("localhost", "127.0.0.1")
    } else {
        trimmed.to_string()
    };
    // Rust qdrant-client speaks gRPC (default 6334). REST is usually 6333.
    if out.ends_with(":6333") {
        out = format!("{}:6334", out.trim_end_matches(":6333"));
        tracing::warn!("rewrote Qdrant REST :6333 -> gRPC :6334 ({out})");
    }
    out
}
