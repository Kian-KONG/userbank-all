from pydantic import field_validator
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    # Canonical embed (prod + laptop): official Q8_0 only (~639MB). Do not switch quant.
    embed_model_path: str = "~/models/Qwen3-Embedding-0.6B-Q8_0.gguf"
    embed_n_threads: int = 10  # ~10–12 on a 12-core host
    embed_n_ctx: int = 8192
    embed_n_batch: int = 1024
    embed_max_batch_size: int = 16
    # -1 = offload all layers to Metal/GPU when llama-cpp is built with GGML_METAL
    embed_n_gpu_layers: int = -1
    embedding_model: str = "qwen3-embedding:0.6b"
    embedding_api_url: str = "https://aigc.bosch.com.cn/llmservice/api/v2/embeddings"
    embedding_api_key: str = ""
    qwen3_embed_instruction: str = (
        "Given a web search query, retrieve relevant passages that answer the query"
    )

    # Bosch AIGC rerank API (required when search_rerank_enabled).
    reranker_api_url: str = "https://aigc.bosch.com.cn/llmservice/api/v1/rerank"
    reranker_api_key: str = ""
    reranker_model: str = "qwen3-rerank"

    llm_api_url: str = "https://aigc.bosch.com.cn/llmservice/api/v1/chat/completions"
    llm_api_key: str = ""
    llm_model: str = "gemini-3.5-flash"
    llm_sql_model: str = "qwen3.8-max"
    qwen_vision_model: str = "qwen3.8-max"
    vision_request_timeout_ms: int = 300_000
    tables_dir: str = "./data/tables"
    table_query_timeout_ms: int = 15_000
    table_query_limit: int = 50

    qdrant_url: str = "http://127.0.0.1:6333"
    rag_internal_secret: str = ""
    qdrant_collection_prefix: str = "knowledge"
    qdrant_timeout: int = 30
    vector_dimension: int = 1024

    search_top_k: int = 10
    search_rerank_enabled: bool = True
    search_rerank_top_k: int = 5
    # Cosine floor on dense_score. BM25-only (no dense_score) stays as rerank
    # candidates, then is dropped if rerank fails or is disabled.
    search_score_threshold: float = 0.3
    # Rerank 0–1 floor. Qwen3 0.0–0.3 = low relevance; filter those out.
    search_rerank_score_threshold: float = 0.3

    host: str = "0.0.0.0"
    port: int = 8760

    model_config = {"env_file": ".env", "env_prefix": "", "extra": "ignore"}

    @field_validator("llm_api_url", "embedding_api_url", "reranker_api_url", mode="before")
    @classmethod
    def _blank_url_falls_back_to_default(cls, value: object, info) -> object:
        # docker-compose passes `${LLM_API_URL:-}` which yields an empty string
        # when unset on the host; treat blank as "use the code default".
        if isinstance(value, str) and not value.strip():
            return cls.model_fields[info.field_name].default
        return value


settings = Settings()
