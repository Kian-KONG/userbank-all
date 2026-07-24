# RAG local / staging setup (API + userbank-rag + Qdrant)

Chat on the slim API already calls remote RAG when `RAG_SERVICE_URL` is set
(`src/modules/rag/rag.client.ts` → `POST /api/v1/retrieve`). Embed / hybrid /
rerank / index live in **userbank-rag**, not in this API.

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
mkdir -p models
./scripts/download-embed-model.sh modelscope   # ~640MB GGUF into ./models or ~/models

# Optional: place reranker GGUF next to it as Qwen3-Reranker-0.6B.Q8_0.gguf

docker compose -f docker-compose.infra.yml --profile rag up -d --build
curl -fsS http://127.0.0.1:8760/health/ready
```

Point the API (host `npm run dev`) at RAG:

```bash
# .env
RAG_SERVICE_URL=http://127.0.0.1:8760
RAG_INTERNAL_SECRET=          # must match userbank-rag if set
```

Or bare-metal RAG (Qdrant from compose, API/RAG on host): see `../userbank-rag/README.md`.

---

## 2. Production / single-host with optional RAG

`.env.prod` (no new secrets required beyond an optional shared secret):

```bash
RAG_SERVICE_URL=http://userbank-rag:8760
RAG_INTERNAL_SECRET=<same-as-rag-container>
# models on host, mounted into userbank-rag:
# EMBED_MODEL_HOST_PATH=./models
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
curl -fsS http://127.0.0.1/api/health   # checks.rag should be ok when configured
```

Contract: [rag-service-contract.yaml](./rag-service-contract.yaml).
