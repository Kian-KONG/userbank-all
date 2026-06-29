# 软件源镜像配置指南

项目涉及的外部源按部署地区提供 3 套预设，所有配置均为项目级注入，不修改系统文件。

## 配置文件速查

| 源 | 配置方式 | 文件 |
|---|---|---|
| npm | `.npmrc` | `userbank-api/.npmrc`、`userbank-web/.npmrc` |
| Docker 基础镜像 | `ARG BASE_REGISTRY` | `Dockerfile` |
| Docker Compose | `DOCKER_MIRROR` env | `.env` |
| Docker 镜像推送 | `DOCKER_REGISTRY` env | `scripts/build-images.sh` 默认 `userbank` |
| K8s 镜像拉取 | `kustomization.yaml` images | `k8s/base/kustomization.yaml` |
| kubectl/minikube | `curl` 直接下载 | — |

## 三套配置对照

### cn（国内通用）

本地开发，机器在国内。

| 源 | 默认值 | 如何启用 |
|---|---|---|
| npm | `https://registry.npmmirror.com/` | `.npmrc` 已配好 |
| Docker 基础镜像 | `docker.m.daocloud.io` | `.env` → `DOCKER_MIRROR=docker.m.daocloud.io` |
| kubectl | 阿里云 OSS 镜像 | 见下方下载命令 |

### aliyun（阿里云 ACK / ACR）

在 cn 基础上叠加阿里云托管服务。

| 源 | 值 |
|---|---|
| 镜像仓库 | `registry.cn-hangzhou.aliyuncs.com/usebank/api` |
| 对象存储 | `oss-cn-hangzhou.aliyuncs.com` |
| 数据库 | 阿里云 RDS PostgreSQL |
| 向量库 | Qdrant（ECS 自建或容器） |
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

### 2. Docker 基础镜像

Dockerfile 第一行声明了 `ARG BASE_REGISTRY=docker.io`，FROM 引用 `${BASE_REGISTRY}/library/node:...`。

```bash
# cn / aliyun
docker build --build-arg BASE_REGISTRY=docker.m.daocloud.io -t xxx .

# global（默认）
docker build .
```

`scripts/build-images.sh` 自动传入 `BASE_REGISTRY`：
```bash
BASE_REGISTRY=docker.m.daocloud.io ./scripts/build-images.sh
# 或 export 为环境变量
```

### 3. docker-compose

`.env` 中的 `DOCKER_MIRROR` 被 `docker-compose.yml` 引用：

```yaml
image: ${DOCKER_MIRROR:-docker.io}/postgres:17.5-alpine
image: ${DOCKER_MIRROR:-docker.io}/qdrant/qdrant:v1.13.5
image: ${DOCKER_MIRROR:-docker.io}/redis:7-alpine
```

```env
# .env — cn / aliyun
DOCKER_MIRROR=docker.m.daocloud.io

# global: 不设置，默认 docker.io
```

### 4. K8s 镜像拉取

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

### 5. kubectl / minikube 下载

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
| 文档解析 (`@llamaindex/liteparse`) | 本地 native binary,无外部依赖 |
| Bosch AIGC Embedding | `https://aigc.bosch.com.cn/llmservice/api/v2/embeddings` |
| Bosch AIGC Reranker | `https://aigc.bosch.com.cn/llmservice/api/rerank` |
| Bosch AIGC LLM | `https://aigc.bosch.com.cn/llmservice/api/v1/chat/completions` |

## 快速配置

### cn 开发环境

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
# .npmrc 改为 registry.npmjs.org（或删除该文件）
# .env 中 DOCKER_MIRROR 留空或设 docker.io
# BASE_REGISTRY 不传，默认 docker.io

DOCKER_REGISTRY=docker.io/myorg ./scripts/build-images.sh
```
