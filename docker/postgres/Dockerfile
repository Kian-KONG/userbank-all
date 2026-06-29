# PostgreSQL 17 with pgvector and pg_textsearch (BM25) for hybrid RAG.
FROM pgvector/pgvector:pg17-bookworm

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    build-essential \
    ca-certificates \
    git \
    postgresql-server-dev-17 \
  && git clone --depth 1 --branch v1.3.0 https://github.com/timescale/pg_textsearch /tmp/pg_textsearch \
  && make -C /tmp/pg_textsearch \
  && make -C /tmp/pg_textsearch install \
  && rm -rf /tmp/pg_textsearch \
  && apt-get purge -y build-essential git postgresql-server-dev-17 \
  && apt-get autoremove -y \
  && rm -rf /var/lib/apt/lists/*
