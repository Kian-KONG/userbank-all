# userbank-rag (Rust)

Standalone RAG sidecar: **Candle** embeddings (Qwen3-Embedding-0.6B), Qdrant hybrid search, cloud rerank/vision.

## Quick start (no api/local)

```bash
cp .env.example .env
# Put secrets in `.env` (gitignored). `cargo run` loads it via dotenvy.

# Minimal local test (no embed weights): EMBED_BACKEND=mock
# Real embed: EMBED_BACKEND=candle + EMBED_MODEL_PATH=...

docker compose up -d qdrant
cargo run -p userbank-rag

curl -s http://127.0.0.1:8760/health
curl -s http://127.0.0.1:8760/health/ready
```

## Secrets

Edit **`.env`** (not `.env.example`):

- `RERANKER_API_KEY` — cloud rerank
- `LLM_API_KEY` — vision (optional)
- `RAG_INTERNAL_SECRET` — optional internal auth

## Make targets

```bash
make rag-up      # qdrant
make rag-test    # unit tests
make rag-check   # cargo check
make rag-run     # cargo run (reads .env)
```

## API

See [docs/rag-service-contract.yaml](docs/rag-service-contract.yaml).

## Memory notes

- Single process, in-process Candle (no TEI sidecar).
- Default `EMBED_N_THREADS=4`.
- `READY_SKIP_EMBED_PROBE=true` skips model load on `/health/ready`.
- Prefer Metal on Mac, CUDA on GPU hosts, CPU otherwise.
