# Build context must be the workspace parent (contains userbank-rag/ and DeepRead/).
# Example: docker build -f userbank-rag/Dockerfile -t userbank/rag:local ..
# Intel production (OpenVINO): docker build -f userbank-rag/Dockerfile.openvino -t userbank/rag:openvino ..
FROM python:3.11-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libglib2.0-0 \
    libgl1 \
    libgomp1 \
    && rm -rf /var/lib/apt/lists/*

COPY DeepRead /deps/DeepRead
RUN pip install --no-cache-dir -e /deps/DeepRead

COPY userbank-rag/pyproject.toml .
COPY userbank-rag/src/ src/

RUN pip install --no-cache-dir -e .

EXPOSE 8760

CMD ["uvicorn", "src.main:app", "--host", "0.0.0.0", "--port", "8760"]
