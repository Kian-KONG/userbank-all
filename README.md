# userbank-rag (Rust)

Standalone RAG sidecar: **Candle** embeddings (Qwen3-Embedding-0.6B), Qdrant hybrid search, cloud rerank/vision.

## Quick start (no api/local)

```bash
cp .env.example .env
# Dev without model weights:
export EMBED_BACKEND=mock

# Optional: real Candle weights
# export EMBED_BACKEND=candle
# export EMBED_MODEL_PATH=~/models/Qwen3-Embedding-0.6B   # HF snapshot dir
# export EMBED_DEVICE=auto   # metal | cuda | cpu

docker compose up -d qdrant
cargo run -p userbank-rag

curl -s http://127.0.0.1:8760/health
curl -s http://127.0.0.1:8760/health/ready
```

## Make targets

```bash
make rag-up      # qdrant + build/run hints
make rag-test    # unit tests
make rag-check   # cargo check
```

## API

See [docs/rag-service-contract.yaml](docs/rag-service-contract.yaml).

Auth: set `RAG_INTERNAL_SECRET` and send header `X-RAG-Secret` on `/api/v1/*` (health is open).

## Memory notes

- Single process, in-process Candle (no TEI sidecar).
- Default `EMBED_N_THREADS=4`.
- `READY_SKIP_EMBED_PROBE=true` skips model load on `/health/ready`.
- Prefer Metal on Mac, CUDA on GPU hosts, CPU otherwise.

## Legacy Python

Previous Python implementation is archived under `legacy-python/` for reference.
