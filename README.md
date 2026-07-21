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

## Main endpoints

- `POST /api/v1/embeddings`
- `POST /api/v1/retrieve`
- `POST /api/v1/index/chunk` · `POST /api/v1/index/batch`
- `DELETE /api/v1/index/{group_id}/{document_id}`
- `POST /api/v1/vision/describe-pages`
- `GET /health/ready`

Contract (api repo): `docs/rag-service-contract.yaml`.
