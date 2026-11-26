# userbank-rag production image (llama-cpp embedding).
# Build from this directory:
#   docker build -t userbank/rag:local \
#     --build-arg PYTHON_IMAGE_REF=docker.m.daocloud.io/library/python:3.11-slim \
#     --build-arg APT_MIRROR=mirrors.aliyun.com \
#     --build-arg PIP_INDEX_URL=https://pypi.tuna.tsinghua.edu.cn/simple \
#     .
#
# Or via userbank-api compose (context: ../userbank-rag).

ARG PYTHON_IMAGE_REF=docker.io/library/python:3.11-slim
FROM ${PYTHON_IMAGE_REF}

ARG APT_MIRROR=mirrors.aliyun.com
ARG PIP_INDEX_URL=https://pypi.tuna.tsinghua.edu.cn/simple
ARG PIP_TRUSTED_HOST=pypi.tuna.tsinghua.edu.cn mirrors.cloud.tencent.com mirrors.aliyun.com
ARG HTTP_PROXY
ARG HTTPS_PROXY
ARG NO_PROXY

ENV HTTP_PROXY=${HTTP_PROXY} \
    HTTPS_PROXY=${HTTPS_PROXY} \
    NO_PROXY=${NO_PROXY} \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_INDEX_URL=${PIP_INDEX_URL} \
    PIP_TRUSTED_HOST="${PIP_TRUSTED_HOST}" \
    UVICORN_WORKERS=1

WORKDIR /app

# Debian apt → domestic mirror (bookworm/slim).
RUN set -eux; \
    if [ -f /etc/apt/sources.list.d/debian.sources ]; then \
      sed -i "s|deb.debian.org|${APT_MIRROR}|g; s|security.debian.org|${APT_MIRROR}|g" \
        /etc/apt/sources.list.d/debian.sources; \
    fi; \
    if [ -f /etc/apt/sources.list ]; then \
      sed -i "s|deb.debian.org|${APT_MIRROR}|g; s|security.debian.org|${APT_MIRROR}|g" \
        /etc/apt/sources.list; \
    fi; \
    apt-get update; \
    apt-get install -y --no-install-recommends \
      build-essential \
      libglib2.0-0 \
      libgl1 \
      libgomp1 \
    ; \
    rm -rf /var/lib/apt/lists/*

COPY pyproject.toml .
COPY src/ src/

# Prefer prebuilt wheels from the CN PyPI mirror (llama-cpp-python manylinux wheels).
RUN pip install -U pip setuptools wheel \
    && pip install -e .

EXPOSE 8760

CMD ["uvicorn", "src.main:app", "--host", "0.0.0.0", "--port", "8760"]
