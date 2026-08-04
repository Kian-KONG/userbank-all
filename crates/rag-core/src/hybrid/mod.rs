use crate::config::Settings;
use crate::embed::{EmbeddingService, InputType};
use crate::error::{RagError, RagResult};
use crate::qdrant::{QdrantService, SearchHit};
use crate::rerank::RerankerService;
use std::sync::Arc;

pub async fn hybrid_search(
    query: &str,
    group_id: &str,
    settings: &Settings,
    qdrant: &QdrantService,
    embedding: &EmbeddingService,
    reranker: &RerankerService,
    document_id: Option<&str>,
    document_ids: Option<&[String]>,
    top_k: Option<usize>,
    rerank_enabled: Option<bool>,
    hybrid_enabled: Option<bool>,
) -> RagResult<Vec<SearchHit>> {
    let vectors = embedding
        .embed(&[query.to_string()], InputType::Query)
        .await?;
    let vector = vectors
        .into_iter()
        .next()
        .ok_or_else(|| RagError::External("Embedding failed".into()))?;

    let final_top_k = top_k.unwrap_or(settings.search_top_k);
    let use_hybrid = hybrid_enabled.unwrap_or(true);
    let candidate_k = settings.hybrid_candidate_k.max(final_top_k);

    let mut results = if use_hybrid {
        qdrant
            .hybrid_search(
                group_id,
                vector,
                query,
                candidate_k,
                document_id,
                document_ids,
            )
            .await?
    } else {
        qdrant
            .dense_search(group_id, vector, candidate_k, document_id, document_ids)
            .await?
    };

    results.retain(|h| h.score >= settings.search_score_threshold);

    let do_rerank = rerank_enabled.unwrap_or(settings.search_rerank_enabled);
    if do_rerank && !results.is_empty() {
        let docs: Vec<String> = results.iter().map(|h| h.text.clone()).collect();
        match reranker.rerank(query, &docs, None, None).await {
            Ok(ranked) => {
                let mut reordered = Vec::new();
                for item in ranked {
                    if let Some(hit) = results.get(item.index).cloned() {
                        let mut hit = hit;
                        hit.score = item.relevance_score;
                        reordered.push(hit);
                    }
                }
                if !reordered.is_empty() {
                    results = reordered;
                }
            }
            Err(err) => {
                tracing::warn!("rerank failed, keeping qdrant order: {err}");
            }
        }
        let cut = settings.search_rerank_top_k.min(final_top_k);
        results.truncate(cut);
    } else {
        results.truncate(final_top_k);
    }

    Ok(results)
}

pub fn hits_to_retrieve(hits: Vec<SearchHit>) -> (Vec<String>, Vec<serde_json::Value>) {
    let chunks: Vec<String> = hits.iter().map(|h| h.text.clone()).collect();
    let citations: Vec<serde_json::Value> = hits
        .iter()
        .map(|h| {
            serde_json::json!({
                "chunk_id": h.chunk_id,
                "document_id": h.document_id,
                "page_number": h.page_number.unwrap_or(0),
                "filename": h.filename,
                "text": h.text,
                "score": h.score,
            })
        })
        .collect();
    (chunks, citations)
}

#[allow(dead_code)]
pub type SharedEmbed = Arc<EmbeddingService>;
