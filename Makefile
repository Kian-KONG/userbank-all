.PHONY: rag-check rag-test rag-up rag-run rag-download-embed

rag-check:
	cargo check -p userbank-rag

rag-test:
	EMBED_BACKEND=mock cargo test -p rag-core --lib

rag-up:
	docker compose up -d qdrant
	@echo "Qdrant on :6333. Next: make rag-download-embed && make rag-run"

rag-download-embed:
	bash scripts/download-embed-model.sh $${EMBED_DOWNLOAD_SOURCE:-modelscope}

rag-run:
	EMBED_BACKEND=$${EMBED_BACKEND:-candle} cargo run -p userbank-rag
