.PHONY: rag-check rag-test rag-up rag-run

rag-check:
	cargo check -p userbank-rag

rag-test:
	EMBED_BACKEND=mock cargo test -p rag-core --lib

rag-up:
	docker compose up -d qdrant
	@echo "Qdrant on :6333. Run: EMBED_BACKEND=mock cargo run -p userbank-rag"

rag-run:
	EMBED_BACKEND=$${EMBED_BACKEND:-mock} cargo run -p userbank-rag
