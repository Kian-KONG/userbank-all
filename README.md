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

## Reranker (production)

**Backend:** `llama-cpp-python` + Voodisss GGUF (not Bosch API)  
`Qwen3-Reranker-0.6B.Q8_0.gguf` (~639 MB).

| Env | Default | Notes |
|-----|---------|--------|
| `RERANKER_MODEL_PATH` | `…/Qwen3-Reranker-0.6B.Q8_0.gguf` | Must be the Voodisss conversion (RANK + cls head). |
| `RERANKER_N_THREADS` | `10` | Use 10–12 on a 12-core CPU. |

Download (manual, not part of prep by default):  
`./scripts/download-rerank-model.sh hf-mirror`

## Main endpoints

- `POST /api/v1/embeddings`
- `POST /api/v1/retrieve`
- `POST /api/v1/index/chunk` · `POST /api/v1/index/batch`
- `DELETE /api/v1/index/{group_id}/{document_id}`
- `POST /api/v1/vision/describe-pages`
- `GET /health/ready`

Contract (api repo): `docs/rag-service-contract.yaml`.
