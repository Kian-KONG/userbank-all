# userbank-rag

Runtime RAG sidecar for UserBank (embed, hybrid retrieve, index, vision, rerank).

## Role vs siblings

| Repo | Role |
|------|------|
| **userbank-rag** (this) | Always-on ML/retrieval service → Qdrant |
| **userbank-api** | Business API; HTTP client to this service |
| **userbank-local** | Laptop-only MinerU/DeepRead ingest; calls this service for `/embeddings` when building upload bundles |
| **userbank-web** | Product UI |

Do **not** delete this repo because “few feature changes remain.” Production chat and knowledge search depend on it.

## Embedding (locked: Q8_0)

**Same file everywhere** — production RAG and laptop ingest (`userbank-local` → this service):

**Backend:** `llama-cpp-python` + official GGUF  
`Qwen3-Embedding-0.6B-Q8_0.gguf` (~639 MB). Dimension 1024.

Startup refuses any other filename (no BF16 / Q6_K / F16).

| Env | Default | Notes |
|-----|---------|--------|
| `EMBED_MODEL_PATH` | `…/Qwen3-Embedding-0.6B-Q8_0.gguf` | Must match exact filename on all hosts. |
| `EMBED_N_THREADS` | `10` | Use 10–12 on a 12-core CPU. |
| `EMBED_MAX_BATCH_SIZE` | `16` | Raise after load testing if needed. |

Download: `./scripts/download-embed-model.sh modelscope`

## Reranker (production / UAT)

**Backend:** Bosch AIGC `POST /api/v1/rerank` with model `qwen3-rerank`.  
Local Voodisss GGUF is fallback only when `RERANKER_API_URL` or the API key is empty.

| Env | Default | Notes |
|-----|---------|--------|
| `RERANKER_API_URL` | `https://aigc.bosch.com.cn/llmservice/api/v1/rerank` | Used when URL + key are both set. |
| `RERANKER_API_KEY` | empty | Falls back to `LLM_API_KEY` / `EMBEDDING_API_KEY`. |
| `RERANKER_MODEL` | `qwen3-rerank` | Bosch model id (not the GGUF `:0.6b` name). |
| `SEARCH_SCORE_THRESHOLD` | `0.3` | Cosine floor on `dense_score`. BM25-only hits stay as rerank candidates, then drop if rerank fails. |
| `SEARCH_RERANK_SCORE_THRESHOLD` | `0.3` | Rerank 0–1 floor. Qwen3 0.0–0.3 = low relevance; those hits are dropped. |

## Main endpoints

- `POST /api/v1/embeddings`
- `POST /api/v1/retrieve`
- `POST /api/v1/index/chunk` · `POST /api/v1/index/batch`
- `DELETE /api/v1/index/{group_id}/{document_id}`
- `POST /api/v1/vision/describe-pages`
- `GET /health/ready`

Contract (api repo): `docs/rag-service-contract.yaml`.
