from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    # Official path: llama_cpp + Qwen3-Embedding-0.6B-Q8_0.gguf (~639MB).
    # OpenVINO remains code-supported but is not the recommended production backend.
    embed_model_path: str = "~/models/Qwen3-Embedding-0.6B-Q8_0.gguf"
    embed_backend: str = "llama_cpp"
    embed_n_threads: int = 10  # ~10–12 on a 12-core host
    embed_n_ctx: int = 8192
    embed_max_batch_size: int = 16
    embed_openvino_model: str = "OpenVINO/Qwen3-Embedding-0.6B-int8-ov"
    embed_openvino_device: str = "CPU"
    embedding_model: str = "qwen3-embedding:0.6b"
    embedding_api_url: str = "https://aigc.bosch.com.cn/llmservice/api/v2/embeddings"
    embedding_api_key: str = ""
    qwen3_embed_instruction: str = (
        "Given a web search query, retrieve relevant passages that answer the query"
    )

    reranker_api_url: str = "https://aigc.bosch.com.cn/llmservice/api/v1/rerank"
    reranker_api_key: str = ""
    reranker_model: str = "qwen3-reranker:0.6b"
    reranker_timeout: int = 120

    llm_api_url: str = "https://aigc.bosch.com.cn/llmservice/api/v1/chat/completions"
    llm_api_key: str = ""
    llm_model: str = "gemini-3.5-flash"
    qwen_vision_model: str = "qwen3.7-plus"
    vision_request_timeout_ms: int = 300_000

    qdrant_url: str = "http://127.0.0.1:6333"
    rag_internal_secret: str = ""
    qdrant_collection_prefix: str = "knowledge"
    qdrant_timeout: int = 30
    vector_dimension: int = 1024

    search_top_k: int = 10
    search_rerank_enabled: bool = True
    search_rerank_top_k: int = 5
    search_score_threshold: float = 0.3

    host: str = "0.0.0.0"
    port: int = 8760

    model_config = {"env_file": ".env", "env_prefix": "", "extra": "ignore"}


settings = Settings()
