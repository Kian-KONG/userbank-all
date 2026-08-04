use rag_core::embed::InputType;
use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize)]
pub struct EmbedRequest {
    pub texts: Vec<String>,
    pub model: Option<String>,
    #[serde(default)]
    pub input_type: InputType,
}

#[derive(Debug, Serialize)]
pub struct EmbedResponse {
    pub embeddings: Vec<Vec<f32>>,
    pub dimension: usize,
    pub model: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct IndexChunkRequest {
    pub document_id: String,
    pub group_id: String,
    pub page_number: i64,
    pub text: String,
    pub chunk_id: Option<String>,
    pub vector: Option<Vec<f32>>,
    pub filename: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct IndexChunkResponse {
    pub chunk_id: String,
    pub page_number: i64,
}

#[derive(Debug, Deserialize)]
pub struct IndexBatchChunk {
    pub chunk_id: Option<String>,
    pub page_number: i64,
    pub text: String,
    pub vector: Option<Vec<f32>>,
}

#[derive(Debug, Deserialize)]
pub struct IndexBatchRequest {
    pub group_id: String,
    pub document_id: String,
    pub filename: Option<String>,
    pub chunks: Vec<IndexBatchChunk>,
}

#[derive(Debug, Serialize)]
pub struct IndexBatchResponse {
    pub indexed: usize,
    pub chunk_ids: Vec<String>,
}

#[derive(Debug, Deserialize)]
pub struct SearchFilters {
    pub document_id: Option<String>,
    pub document_ids: Option<Vec<String>>,
}

#[derive(Debug, Deserialize)]
pub struct SearchRequest {
    pub query: String,
    pub collection: String,
    pub filters: Option<SearchFilters>,
    pub top_k: Option<usize>,
    pub rerank_enabled: Option<bool>,
    #[serde(default = "default_true")]
    pub hybrid_enabled: bool,
}

#[derive(Debug, Deserialize)]
pub struct RetrieveRequest {
    pub query: String,
    pub group_id: String,
    pub filters: Option<SearchFilters>,
    pub top_k: Option<usize>,
    pub rerank_enabled: Option<bool>,
    #[serde(default = "default_true")]
    pub hybrid_enabled: bool,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Deserialize)]
pub struct RerankRequest {
    pub query: String,
    pub documents: Vec<serde_json::Value>,
    pub model: Option<String>,
    pub top_n: Option<usize>,
}

#[derive(Debug, Deserialize)]
pub struct VisionRequest {
    pub pages: Vec<rag_core::vision::VisionPage>,
}
