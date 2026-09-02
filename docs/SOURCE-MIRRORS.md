# 软件源镜像配置指南

项目涉及的外部源按部署地区提供 3 套预设，所有配置均为项目级注入，不修改系统文件。

## 配置文件速查

| 源 | 配置方式 | 文件 |
|---|---|---|
| npm | `.npmrc`（Docker build 会 COPY 进镜像） | `userbank-api/.npmrc`、`userbank-web/.npmrc` |
| Debian apt | `APT_MIRROR` build-arg | `Dockerfile`、`docker/postgres/Dockerfile` |
| Docker Hub 拉取/基础镜像 | `DOCKER_MIRROR` + `*_IMAGE_REF` | `.env.prod`、`.env.staging`、`.env` |
| Web 构建基础镜像 | `WEB_BASE_REGISTRY` | compose build args → `userbank-web/Dockerfile` |
| API 构建 Node 基础镜像 | `NODE_IMAGE_REF` | compose build args → `Dockerfile` |
| RAG Postgres 基础镜像 | `PGVECTOR_BASE_IMAGE` | compose build args → `docker/postgres/Dockerfile` |
| K8s 镜像拉取 | `kustomization.yaml` images | `k8s/base/kustomization.yaml` |

## 三套配置对照

### cn（国内通用）

本地开发，机器在国内。

| 源 | 默认值 | 如何启用 |
|---|---|---|
| npm | `https://registry.npmmirror.com/` | `.npmrc` 已配好；Docker build 会 COPY |
| Debian apt | `mirrors.aliyun.com` | `APT_MIRROR`（compose 默认已设） |
| Docker Hub 镜像 | `docker.m.daocloud.io` | `.env.prod` / `.env.staging` / `.env` 已配 `DOCKER_MIRROR` |
| GHCR（Logto） | DaoCloud 代理路径 | `LOGTO_IMAGE_REF=docker.m.daocloud.io/ghcr.io/logto-io/logto:…` |

### aliyun（阿里云 ACK / ACR）

在 cn 基础上叠加阿里云托管服务。

| 源 | 值 |
|---|---|
| 镜像仓库 | `registry.cn-hangzhou.aliyuncs.com/usebank/api` |
| 对象存储 | `oss-cn-hangzhou.aliyuncs.com` |
| 数据库 | 阿里云 RDS PostgreSQL |
| 向量搜索 | PostgreSQL 存 embedding JSON，进程内 cosine 索引 |
| Redis | 阿里云云数据库 Redis |
| npm / Docker 基础镜像 | 同 cn |

### global（国际）

| 源 | 值 |
|---|---|
| npm | `https://registry.npmjs.org/` |
| Docker 基础镜像 | `docker.io`（默认） |
| kubectl | `https://dl.k8s.io/...` |

## 各源详细配置

### 1. npm

`userbank-api/.npmrc`:
```ini
# cn / aliyun
registry=https://registry.npmmirror.com/

# global
# registry=https://registry.npmjs.org/
```

`userbank-web/.npmrc` 同上。

Docker 构建时会 `COPY .npmrc`，容器内 `npm ci` 同样走 npmmirror。

### 2. Debian apt

API 与 RAG Postgres 自定义镜像在 `apt-get` 前将 Debian 源替换为 `APT_MIRROR`（默认 `mirrors.aliyun.com`）：

```env
APT_MIRROR=mirrors.aliyun.com
```

### 3. Docker 基础镜像

`userbank-web/Dockerfile` 使用 `BASE_REGISTRY`（compose 传入 `WEB_BASE_REGISTRY` 或 `DOCKER_MIRROR`）。

API `Dockerfile` 使用 `NODE_IMAGE_REF`（compose 传入，默认可带 `DOCKER_MIRROR` 前缀）。

```bash
# cn / aliyun — 已在 .env.prod.example 写好
DOCKER_MIRROR=docker.m.daocloud.io
NODE_IMAGE_REF=docker.m.daocloud.io/library/node:24.11.1-bookworm-slim
WEB_BASE_REGISTRY=docker.m.daocloud.io
PGVECTOR_BASE_IMAGE=docker.m.daocloud.io/pgvector/pgvector:pg17-bookworm
LOGTO_IMAGE_REF=docker.m.daocloud.io/ghcr.io/logto-io/logto:1.29.0

# global — 清空 DOCKER_MIRROR，改回 docker.io / ghcr.io 直链
```

### 4. docker-compose

`.env` / `.env.prod` / `.env.staging` 中的 `DOCKER_MIRROR` 被各 compose 文件引用：

```yaml
image: ${REDIS_IMAGE_REF:-${DOCKER_MIRROR:-docker.io}/library/redis:7.4.1-alpine}
```

```env
# cn / aliyun — .env.prod.example / .env.staging.example 已默认
DOCKER_MIRROR=docker.m.daocloud.io

# global: DOCKER_MIRROR= 或不设置，并使用 docker.io/* 完整 refs
```

**single-host / staging deploy** 读取 `.env.prod` / `.env.staging`，无需在脚本里单独传参：

```bash
bash scripts/deploy-single-host.sh
bash scripts/deploy-staging.sh
```

### 5. K8s 镜像拉取

`k8s/base/kustomization.yaml`：
```yaml
images:
  - name: userbank-api
    newName: registry.cn-hangzhou.aliyuncs.com/usebank/api  # aliyun
    newTag: 20260520-b61175c
```

`scripts/build-images.sh` 运行后自动更新 tag（用 sed），`newName` 通过 `DOCKER_REGISTRY` 注入：

```bash
DOCKER_REGISTRY=registry.cn-hangzhou.aliyuncs.com/usebank ./scripts/build-images.sh
```

### 6. kubectl / minikube 下载

```bash
# cn / aliyun — 阿里云 OSS 镜像
curl -Lo /usr/local/bin/kubectl \
  "https://storage.googleapis.com/kubernetes-release/release/v1.32.3/bin/linux/amd64/kubectl"
# 若 storage.googleapis.com 不通，可用阿里云镜像
# https://mirrors.aliyun.com/kubernetes/apt/pool/...

# global
curl -Lo /usr/local/bin/kubectl \
  "https://dl.k8s.io/release/v1.32.3/bin/linux/amd64/kubectl"
chmod +x /usr/local/bin/kubectl

# minikube
curl -Lo /usr/local/bin/minikube \
  "https://storage.googleapis.com/minikube/releases/latest/minikube-linux-amd64"
chmod +x /usr/local/bin/minikube

# minikube 国内启动
minikube start --image-mirror-country=cn --cpus 4 --memory 8192
```

## 已在国内的外 API（无需镜像）

这些 API 服务端在国内部署，直接调用即可：

| 服务 | 地址 |
|---|---|
| 文档解析（persona 上传） | 进程内 JS（`unpdf` / `mammoth`），无外部服务 |
| Bosch AIGC Embedding | `https://aigc.bosch.com.cn/llmservice/api/v2/embeddings` |
| Bosch AIGC Reranker | `https://aigc.bosch.com.cn/llmservice/api/v1/rerank` |
| Bosch AIGC LLM | `https://aigc.bosch.com.cn/llmservice/api/v1/chat/completions` |

## 快速配置

### cn single-host / staging 部署

```bash
# 1. 从 example 复制 env（已含 DOCKER_MIRROR / APT_MIRROR / 各 *_IMAGE_REF）
cp .env.prod.example .env.prod      # 或 .env.staging.example → .env.staging

# 2. 部署（compose 自动用 env 里的镜像源）
bash scripts/deploy-single-host.sh
bash scripts/deploy-staging.sh
```

### cn 本地开发

```bash
# 1. npm 源（.npmrc 已配好）
npm install

# 2. Docker 源（.env 已配 DOCKER_MIRROR=docker.m.daocloud.io）
docker compose -f docker-compose.infra.yml up -d

# 3. 启动
npm run dev
```

### aliyun 部署

```bash
# 1. 在 .env 和 k8s/base/secrets.yaml 中填入阿里云服务连接串
#    RDS、Redis、OSS Bucket、ACR 仓库地址

# 2. 构建并推送镜像
DOCKER_REGISTRY=registry.cn-hangzhou.aliyuncs.com/usebank \
BASE_REGISTRY=docker.m.daocloud.io \
  ./scripts/build-images.sh

# 3. 部署
kubectl apply -k k8s/overlays/ack
```

### global 部署

```bash
# .npmrc 改为 registry.npmjs.org
# .env.prod 中 DOCKER_MIRROR= 且 *_IMAGE_REF 改回 docker.io / ghcr.io 直链
```
