use std::env;
use std::path::PathBuf;

#[derive(Debug, Clone)]
pub struct Settings {
    pub embed_model_id: String,
    pub embed_model_path: Option<PathBuf>,
    pub embed_device: String,
    pub embed_n_threads: usize,
    pub embed_max_seq_len: usize,
    pub embed_max_batch_size: usize,
    pub embedding_model: String,
    pub qwen3_embed_instruction: String,
    pub vector_dimension: usize,
    pub ready_skip_embed_probe: bool,

    pub reranker_api_url: String,
    pub reranker_api_key: String,
    pub reranker_model: String,
    pub reranker_timeout_secs: u64,

    pub llm_api_url: String,
    pub llm_api_key: String,
    pub qwen_vision_model: String,
    pub vision_request_timeout_ms: u64,

    pub qdrant_url: String,
    pub qdrant_collection_prefix: String,
    pub qdrant_timeout_secs: u64,
    pub rag_internal_secret: String,

    pub search_top_k: usize,
    pub search_rerank_enabled: bool,
    pub search_rerank_top_k: usize,
    pub search_score_threshold: f32,
    pub hybrid_candidate_k: usize,

    pub host: String,
    pub port: u16,
}

impl Default for Settings {
    fn default() -> Self {
        Self::from_env()
    }
}

impl Settings {
    pub fn from_env() -> Self {
        Self {
            embed_model_id: env_string("EMBED_MODEL_ID", "Qwen/Qwen3-Embedding-0.6B"),
            embed_model_path: env_opt_path("EMBED_MODEL_PATH"),
            embed_device: env_string("EMBED_DEVICE", "auto"),
            embed_n_threads: env_parse("EMBED_N_THREADS", 4_usize),
            embed_max_seq_len: env_parse("EMBED_MAX_SEQ_LEN", 8192_usize),
            embed_max_batch_size: env_parse("EMBED_MAX_BATCH_SIZE", 8_usize),
            embedding_model: env_string("EMBEDDING_MODEL", "qwen3-embedding:0.6b"),
            qwen3_embed_instruction: env_string(
                "QWEN3_EMBED_INSTRUCTION",
                "Given a web search query, retrieve relevant passages that answer the query",
            ),
            vector_dimension: env_parse("VECTOR_DIMENSION", 1024_usize),
            ready_skip_embed_probe: env_bool("READY_SKIP_EMBED_PROBE", false),

            reranker_api_url: env_string(
                "RERANKER_API_URL",
                "https://aigc.bosch.com.cn/llmservice/api/v1/rerank",
            ),
            reranker_api_key: env_string("RERANKER_API_KEY", ""),
            reranker_model: env_string("RERANKER_MODEL", "qwen3-reranker:0.6b"),
            reranker_timeout_secs: env_parse("RERANKER_TIMEOUT_SECS", 120_u64),

            llm_api_url: env_string(
                "LLM_API_URL",
                "https://aigc.bosch.com.cn/llmservice/api/v1/chat/completions",
            ),
            llm_api_key: env_string("LLM_API_KEY", ""),
            qwen_vision_model: env_string("QWEN_VISION_MODEL", "qwen3.7-plus"),
            vision_request_timeout_ms: env_parse("VISION_REQUEST_TIMEOUT_MS", 300_000_u64),

            qdrant_url: env_string("QDRANT_URL", "http://127.0.0.1:6333"),
            qdrant_collection_prefix: env_string("QDRANT_COLLECTION_PREFIX", "knowledge"),
            qdrant_timeout_secs: env_parse("QDRANT_TIMEOUT_SECS", 30_u64),
            rag_internal_secret: env_string("RAG_INTERNAL_SECRET", ""),

            search_top_k: env_parse("SEARCH_TOP_K", 10_usize),
            search_rerank_enabled: env_bool("SEARCH_RERANK_ENABLED", true),
            search_rerank_top_k: env_parse("SEARCH_RERANK_TOP_K", 5_usize),
            search_score_threshold: env_parse("SEARCH_SCORE_THRESHOLD", 0.3_f32),
            hybrid_candidate_k: env_parse("HYBRID_CANDIDATE_K", 20_usize),

            host: env_string("HOST", "0.0.0.0"),
            port: env_parse("PORT", 8760_u16),
        }
    }
}

fn env_string(key: &str, default: &str) -> String {
    env::var(key).unwrap_or_else(|_| default.to_string())
}

fn env_opt_path(key: &str) -> Option<PathBuf> {
    env::var(key).ok().and_then(|v| {
        let trimmed = v.trim();
        if trimmed.is_empty() {
            None
        } else {
            Some(PathBuf::from(shellexpand_tilde(trimmed)))
        }
    })
}

fn env_parse<T: std::str::FromStr>(key: &str, default: T) -> T {
    env::var(key)
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(default)
}

fn env_bool(key: &str, default: bool) -> bool {
    match env::var(key) {
        Ok(v) => matches!(
            v.trim().to_ascii_lowercase().as_str(),
            "1" | "true" | "yes" | "on"
        ),
        Err(_) => default,
    }
}

fn shellexpand_tilde(path: &str) -> String {
    if let Some(rest) = path.strip_prefix("~/") {
        if let Some(home) = env::var_os("HOME") {
            return PathBuf::from(home).join(rest).display().to_string();
        }
    }
    if path == "~" {
        if let Some(home) = env::var_os("HOME") {
            return PathBuf::from(home).display().to_string();
        }
    }
    path.to_string()
}
