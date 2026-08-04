use crate::auth::require_rag_secret;
use crate::dto::*;
use crate::state::AppState;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::middleware;
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, post};
use axum::{Json, Router};
use rag_core::embed::InputType;
use rag_core::error::RagError;
use rag_core::hybrid::{hits_to_retrieve, hybrid_search};
use rag_core::qdrant::BatchChunk;
use rag_core::rerank::document_text;

pub fn health_routes() -> Router<AppState> {
    Router::new()
        .route("/health", get(health))
        .route("/health/ready", get(health_ready))
        .route("/api/v1/health", get(health))
        .route("/api/v1/health/ready", get(health_ready))
}

pub fn api_routes(state: AppState) -> Router<AppState> {
    Router::new()
        .route("/embeddings", post(embeddings))
        .route("/index/chunk", post(index_chunk))
        .route("/index/batch", post(index_batch))
        .route("/index/{group_id}/{document_id}", delete(delete_index))
        .route("/search", post(search))
        .route("/retrieve", post(retrieve))
        .route("/rerank", post(rerank))
        .route("/vision/describe-pages", post(vision_describe))
        .layer(middleware::from_fn_with_state(state, require_rag_secret))
}

async fn health() -> impl IntoResponse {
    Json(serde_json::json!({"status": "ok", "version": "1.0.0"}))
}

async fn health_ready(State(state): State<AppState>) -> Response {
    let mut checks = serde_json::Map::new();
    checks.insert("api".into(), serde_json::json!("ok"));

    match state.qdrant.ping().await {
        Ok(()) => checks.insert("qdrant".into(), serde_json::json!("ok")),
        Err(e) => checks.insert("qdrant".into(), serde_json::json!(e.to_string())),
    };
    match state.embedding.probe().await {
        Ok(()) => checks.insert("embedding".into(), serde_json::json!("ok")),
        Err(e) => checks.insert("embedding".into(), serde_json::json!(e.to_string())),
    };
    match state.reranker.probe().await {
        Ok(()) => checks.insert("reranker".into(), serde_json::json!("ok")),
        Err(e) => checks.insert("reranker".into(), serde_json::json!(e.to_string())),
    };

    let degraded = checks.values().any(|v| v.as_str() != Some("ok"));
    let status = if degraded { "degraded" } else { "ok" };
    let code = if degraded {
        StatusCode::SERVICE_UNAVAILABLE
    } else {
        StatusCode::OK
    };
    (
        code,
        Json(serde_json::json!({
            "status": status,
            "version": "1.0.0",
            "checks": checks,
        })),
    )
        .into_response()
}

async fn embeddings(
    State(state): State<AppState>,
    Json(body): Json<EmbedRequest>,
) -> Result<impl IntoResponse, ApiError> {
    let embeddings = state
        .embedding
        .embed(&body.texts, body.input_type)
        .await?;
    Ok(Json(EmbedResponse {
        dimension: state.embedding.dimension(),
        model: body.model.or_else(|| Some(state.embedding.model_name().to_string())),
        embeddings,
    }))
}

async fn index_chunk(
    State(state): State<AppState>,
    Json(body): Json<IndexChunkRequest>,
) -> Result<impl IntoResponse, ApiError> {
    let vector = match body.vector {
        Some(v) => v,
        None => state
            .embedding
            .embed(&[body.text.clone()], InputType::Document)
            .await?
            .into_iter()
            .next()
            .ok_or_else(|| RagError::msg("embed returned empty"))?,
    };
    let chunk_id = state
        .qdrant
        .upsert_chunk(
            &body.group_id,
            &body.document_id,
            body.page_number,
            &body.text,
            vector,
            body.chunk_id,
            body.filename,
            None,
        )
        .await?;
    Ok(Json(IndexChunkResponse {
        chunk_id,
        page_number: body.page_number,
    }))
}

async fn index_batch(
    State(state): State<AppState>,
    Json(body): Json<IndexBatchRequest>,
) -> Result<impl IntoResponse, ApiError> {
    let mut prepared = Vec::with_capacity(body.chunks.len());
    for chunk in body.chunks {
        let vector = match chunk.vector {
            Some(v) => v,
            None => state
                .embedding
                .embed(&[chunk.text.clone()], InputType::Document)
                .await?
                .into_iter()
                .next()
                .ok_or_else(|| RagError::msg("embed returned empty"))?,
        };
        prepared.push(BatchChunk {
            chunk_id: chunk.chunk_id,
            page_number: chunk.page_number,
            text: chunk.text,
            vector,
        });
    }
    let (indexed, chunk_ids) = state
        .qdrant
        .upsert_batch(
            &body.group_id,
            &body.document_id,
            body.filename,
            prepared,
        )
        .await?;
    Ok(Json(IndexBatchResponse { indexed, chunk_ids }))
}

async fn delete_index(
    State(state): State<AppState>,
    Path((group_id, document_id)): Path<(String, String)>,
) -> Result<impl IntoResponse, ApiError> {
    let deleted_count = state.qdrant.delete_document(&group_id, &document_id).await?;
    Ok(Json(serde_json::json!({ "deleted_count": deleted_count })))
}

async fn search(
    State(state): State<AppState>,
    Json(body): Json<SearchRequest>,
) -> Result<impl IntoResponse, ApiError> {
    let (document_id, document_ids) = split_filters(body.filters.as_ref());
    let hits = hybrid_search(
        &body.query,
        &body.collection,
        &state.settings,
        &state.qdrant,
        &state.embedding,
        &state.reranker,
        document_id,
        document_ids.as_deref(),
        body.top_k,
        body.rerank_enabled,
        Some(body.hybrid_enabled),
    )
    .await?;
    let results: Vec<_> = hits
        .into_iter()
        .map(|h| {
            serde_json::json!({
                "chunk_id": h.chunk_id,
                "document_id": h.document_id,
                "page_number": h.page_number,
                "section_id": h.section_id,
                "paragraph_index": h.paragraph_index,
                "section_title": h.section_title,
                "text": h.text,
                "score": h.score,
                "metadata": h.metadata,
            })
        })
        .collect();
    Ok(Json(serde_json::json!({ "results": results })))
}

async fn retrieve(
    State(state): State<AppState>,
    Json(body): Json<RetrieveRequest>,
) -> Result<impl IntoResponse, ApiError> {
    let (document_id, document_ids) = split_filters(body.filters.as_ref());
    let hits = hybrid_search(
        &body.query,
        &body.group_id,
        &state.settings,
        &state.qdrant,
        &state.embedding,
        &state.reranker,
        document_id,
        document_ids.as_deref(),
        body.top_k,
        body.rerank_enabled,
        Some(body.hybrid_enabled),
    )
    .await?;
    let (chunks, citations) = hits_to_retrieve(hits);
    Ok(Json(serde_json::json!({
        "chunks": chunks,
        "citations": citations,
    })))
}

async fn rerank(
    State(state): State<AppState>,
    Json(body): Json<RerankRequest>,
) -> Result<impl IntoResponse, ApiError> {
    let mut docs = Vec::new();
    for d in &body.documents {
        docs.push(document_text(d)?);
    }
    let results = state
        .reranker
        .rerank(
            &body.query,
            &docs,
            body.model.as_deref(),
            body.top_n,
        )
        .await?;
    Ok(Json(serde_json::json!({ "results": results })))
}

async fn vision_describe(
    State(state): State<AppState>,
    Json(body): Json<VisionRequest>,
) -> Result<impl IntoResponse, ApiError> {
    if body.pages.is_empty() {
        return Err(ApiError(RagError::BadRequest(
            "pages must not be empty".into(),
        )));
    }
    let descriptions = state
        .vision
        .describe_pages_with_downgrade(&body.pages)
        .await?;
    Ok(Json(serde_json::json!({ "descriptions": descriptions })))
}

fn split_filters(
    filters: Option<&SearchFilters>,
) -> (Option<&str>, Option<Vec<String>>) {
    match filters {
        Some(f) => (
            f.document_id.as_deref(),
            f.document_ids.clone(),
        ),
        None => (None, None),
    }
}

pub struct ApiError(pub RagError);

impl From<RagError> for ApiError {
    fn from(value: RagError) -> Self {
        Self(value)
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let (code, msg) = match &self.0 {
            RagError::Unauthorized => (StatusCode::UNAUTHORIZED, self.0.to_string()),
            RagError::NotFound(m) => (StatusCode::NOT_FOUND, m.clone()),
            RagError::BadRequest(m) => (StatusCode::BAD_REQUEST, m.clone()),
            RagError::External(m) => (StatusCode::BAD_GATEWAY, m.clone()),
            RagError::Message(m) => (StatusCode::INTERNAL_SERVER_ERROR, m.clone()),
            RagError::Anyhow(e) => (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
        };
        (code, Json(serde_json::json!({ "error": msg }))).into_response()
    }
}
