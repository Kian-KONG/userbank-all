FROM python:3.11-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libglib2.0-0 \
    libgl1 \
    libgomp1 \
    && rm -rf /var/lib/apt/lists/*

COPY pyproject.toml .
COPY src/ src/

# MinerU + DeepRead from PyPI (same as production); userbank-rag installed editable.
RUN pip install --no-cache-dir -e .

EXPOSE 8760

CMD ["uvicorn", "src.main:app", "--host", "0.0.0.0", "--port", "8760"]
