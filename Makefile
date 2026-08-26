PIP_INDEX := https://pypi.tuna.tsinghua.edu.cn/simple

.PHONY: rag-up rag-run rag-download-embed rag-test

rag-up:
	docker compose up -d qdrant
	@echo "Qdrant on :6333. Next: make rag-download-embed && make rag-run"

rag-download-embed:
	bash scripts/download-embed-model.sh $${EMBED_DOWNLOAD_SOURCE:-modelscope}

rag-run:
	@test -d .venv || python3 -m venv .venv
	.venv/bin/pip install -q -U pip -i $(PIP_INDEX)
	.venv/bin/pip install -q -e ".[dev]" -i $(PIP_INDEX)
	.venv/bin/uvicorn src.main:app --host $${HOST:-0.0.0.0} --port $${PORT:-8760}

rag-test:
	@test -d .venv || python3 -m venv .venv
	.venv/bin/pip install -q -e ".[dev]" -i $(PIP_INDEX)
	.venv/bin/pytest -q
