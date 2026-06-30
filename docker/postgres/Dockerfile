# PostgreSQL 17 with pgvector and pg_textsearch (BM25) for hybrid RAG.
ARG PGVECTOR_IMAGE=docker.io/pgvector/pgvector:pg17-bookworm
FROM ${PGVECTOR_IMAGE}

ARG APT_MIRROR=mirrors.aliyun.com

RUN set -eux; \
    if [ -f /etc/apt/sources.list.d/debian.sources ]; then \
      sed -i \
        -e "s|deb.debian.org|${APT_MIRROR}|g" \
        -e "s|security.debian.org|${APT_MIRROR}|g" \
        /etc/apt/sources.list.d/debian.sources; \
    elif [ -f /etc/apt/sources.list ]; then \
      sed -i \
        -e "s|deb.debian.org|${APT_MIRROR}|g" \
        -e "s|security.debian.org|${APT_MIRROR}|g" \
        /etc/apt/sources.list; \
    fi; \
    apt-get update \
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
  && rm -rf /var/lib/apt/lists/* \
  && echo "shared_preload_libraries = 'pg_textsearch'" >> /usr/share/postgresql/postgresql.conf.sample
