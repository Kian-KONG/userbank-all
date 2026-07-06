FROM python:3.11-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential libglib2.0-0 libgl1-mesa-glx && \
    rm -rf /var/lib/apt/lists/*

RUN pip install --no-cache-dir pymupdf httpx qdrant-client fastapi uvicorn python-multipart pydantic-settings

COPY pyproject.toml .
COPY src/ src/

EXPOSE 8760

# MinerU and DeepRead mounted at /opt/MinerU and /opt/DeepRead
# Install them at startup to keep build light
CMD pip install -q -e /opt/MinerU -e /opt/DeepRead /app && \
    uvicorn src.main:app --host 0.0.0.0 --port 8760
