# RAG local / staging setup (API + userbank-rag + Qdrant)

Chat on the slim API already calls remote RAG when `RAG_SERVICE_URL` is set
(`src/modules/rag/rag.client.ts` → `POST /api/v1/retrieve`). Embed / hybrid /
rerank / index live in **userbank-rag** (Python + llama-cpp), not in this API.

| Component | Port | Role |
|-----------|------|------|
| userbank-api | 3000 | Auth, persona, chat orchestration |
| userbank-rag | 8760 | Embed, retrieve, index, rerank |
| Qdrant | 6333 | Vector store (per-org collections) |
| PostgreSQL | 5432 | App metadata (not used for hybrid search) |

HTTP knowledge upload stays off by default (`KNOWLEDGE_UPLOAD_ENABLED=false`).
Index content via SSH / rag `/api/v1/index/*`.

---

## 1. Local infra with RAG profile

```bash
cd userbank-api
# Canonical Q8_0 GGUF (~639MB) — same file for prod RAG and laptop ingest:
./scripts/download-embed-model.sh modelscope   # -> ~/models/Qwen3-Embedding-0.6B-Q8_0.gguf

docker compose -f docker-compose.infra.yml --profile rag up -d --build
curl -fsS http://127.0.0.1:8760/health/ready
```

Point the API (host `npm run dev`) at RAG:

```bash
# .env
RAG_SERVICE_URL=http://127.0.0.1:8760
RAG_INTERNAL_SECRET=          # must match userbank-rag if set
# RAG_QUERY_REWRITE_ENABLED=true   # follow-up → standalone retrieve query
# RAG_MULTI_QUERY_ENABLED=false    # extra paraphrases; keep off unless testing
# RAG_MULTI_QUERY_COUNT=3
```

Bare-metal RAG on Mac (Metal): see `../userbank-rag/README.md`
(`EMBED_MODEL_PATH=~/models/Qwen3-Embedding-0.6B-Q8_0.gguf`,
`EMBED_N_GPU_LAYERS=-1` when llama-cpp is built with Metal).

---

## 2. Production / single-host with optional RAG

`.env.prod` (no new secrets required beyond an optional shared secret):

```bash
RAG_SERVICE_URL=http://userbank-rag:8760
RAG_INTERNAL_SECRET=<same-as-rag-container>
# On the host, download once then bind-mount:
#   EMBED_MODEL_DIR=./models bash ../userbank-rag/scripts/download-embed-model.sh
# EMBED_MODEL_HOST_PATH=./models
# EMBED_MODEL_PATH=/models/Qwen3-Embedding-0.6B-Q8_0.gguf
# RERANKER_MODEL_PATH=/models/Qwen3-Reranker-0.6B.Q8_0.gguf
# SEARCH_SCORE_THRESHOLD=0.3
# SEARCH_RERANK_SCORE_THRESHOLD=0
# RAG_QUERY_REWRITE_ENABLED=true
# RAG_MULTI_QUERY_ENABLED=false
# LLM_SQL_MODEL=qwen3.8-max
# QWEN_VISION_MODEL=qwen3.8-max
```

Deploy:

```bash
ENABLE_RAG=1 bash scripts/deploy-single-host.sh
# or ENABLE_RAG=auto when RAG_SERVICE_URL contains "userbank-rag"
```

Production without RAG: leave `RAG_SERVICE_URL` empty and do not set `ENABLE_RAG=1`.

---

## 3. Smoke checks

```bash
curl -fsS http://127.0.0.1:8760/health/ready
curl -fsS http://127.0.0.1:3000/api/health
```

`health/ready` is `degraded` if Qdrant, embedding, or rerank fail. Production/UAT rerank uses Bosch `qwen3-rerank` (`RERANKER_API_URL` + `LLM_API_KEY`). Local GGUF is only the fallback when the API key is empty. Leave `SEARCH_RERANK_SCORE_THRESHOLD=0` until API scores are calibrated.
