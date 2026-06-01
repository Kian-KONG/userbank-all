ARG BASE_REGISTRY=docker.io
ARG TARGETPLATFORM
FROM --platform=${TARGETPLATFORM} ${BASE_REGISTRY}/library/node:24-bookworm-slim AS builder

# Build-time proxy support (for corporate networks)
ARG HTTP_PROXY
ARG HTTPS_PROXY
ARG NO_PROXY
ENV HTTP_PROXY=${HTTP_PROXY} \
    HTTPS_PROXY=${HTTPS_PROXY} \
    NO_PROXY=${NO_PROXY}

WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY tsconfig.json ./
COPY src/ ./src/
RUN npm run build

ARG TARGETPLATFORM
FROM --platform=${TARGETPLATFORM} ${BASE_REGISTRY}/library/node:24-bookworm-slim AS runner
WORKDIR /app
RUN groupadd --system app && useradd --system --gid app --create-home --home-dir /home/app app
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY package.json ./
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3000/health',r=>{process.exit(r.statusCode===200?0:1)})"
CMD ["node", "dist/server.js"]
