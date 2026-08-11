# userbank-rag (Rust)

Standalone RAG sidecar: **Candle** embeddings (Qwen3-Embedding-0.6B), Qdrant hybrid search, cloud rerank/vision.

## Quick start (no api/local)

```bash
cp .env.example .env
# Put secrets in `.env` (gitignored). `cargo run` loads it via dotenvy.

# Candle needs an HF snapshot (safetensors), not GGUF:
make rag-download-embed          # -> ~/models/Qwen3-Embedding-0.6B
# EMBED_BACKEND=candle
# EMBED_MODEL_PATH=~/models/Qwen3-Embedding-0.6B
# EMBED_DEVICE=auto              # Metal on Mac, CUDA on GPU hosts, else CPU

# Minimal test without weights: EMBED_BACKEND=mock

docker compose up -d qdrant
cargo run -p userbank-rag

curl -s http://127.0.0.1:8760/health
curl -s http://127.0.0.1:8760/health/ready
```

## Production host

On the Ubuntu amd64 server, download once onto the host bind-mount (same script):

```bash
EMBED_MODEL_DIR=./models ./scripts/download-embed-model.sh modelscope
# compose mounts ./models -> /models
# EMBED_MODEL_PATH=/models/Qwen3-Embedding-0.6B
# EMBED_BACKEND=candle EMBED_DEVICE=cpu
```

## Secrets

Edit **`.env`** (not `.env.example`):

- `RERANKER_API_KEY` — cloud rerank
- `LLM_API_KEY` — vision (optional)
- `RAG_INTERNAL_SECRET` — optional internal auth

## Make targets

```bash
make rag-up               # qdrant
make rag-download-embed   # HF safetensors -> ~/models/Qwen3-Embedding-0.6B
make rag-test             # unit tests (mock embed)
make rag-check            # cargo check
make rag-run              # cargo run (default EMBED_BACKEND=candle)
```

## API

See [docs/rag-service-contract.yaml](docs/rag-service-contract.yaml).

## Memory notes

- Single process, in-process Candle (no TEI sidecar).
- Default `EMBED_N_THREADS=4`.
- `READY_SKIP_EMBED_PROBE=true` skips model load on `/health/ready`.
- Prefer Metal on Mac, CUDA on GPU hosts, CPU otherwise.
