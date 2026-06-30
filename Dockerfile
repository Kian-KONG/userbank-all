ARG NODE_IMAGE_REF=docker.io/library/node:24.11.1-bookworm-slim
ARG TARGETPLATFORM
FROM --platform=${TARGETPLATFORM} ${NODE_IMAGE_REF} AS builder

# Build-time proxy support (for corporate networks)
ARG HTTP_PROXY
ARG HTTPS_PROXY
ARG NO_PROXY
ENV HTTP_PROXY=${HTTP_PROXY} \
    HTTPS_PROXY=${HTTPS_PROXY} \
    NO_PROXY=${NO_PROXY}

WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY tsconfig.json ./
COPY src/ ./src/
RUN npm run build

ARG TARGETPLATFORM
FROM --platform=${TARGETPLATFORM} ${NODE_IMAGE_REF} AS runner

# Shanghai / CN: default Aliyun Debian mirror; override with --build-arg APT_MIRROR=...
ARG APT_MIRROR=mirrors.aliyun.com
ARG GIT_SHA=unknown
ARG BUILD_TIME=unknown

WORKDIR /app
ENV APP_GIT_SHA=${GIT_SHA} APP_BUILD_TIME=${BUILD_TIME}
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt/lists,sharing=locked \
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
    fi \
 && apt-get update \
 && apt-get install -y --no-install-recommends fontconfig \
 && rm -rf /var/lib/apt/lists/*
RUN groupadd --system app && useradd --system --gid app --create-home --home-dir /home/app app
RUN mkdir -p /app/data/knowledge /app/data/avatars && chown -R app:app /app/data
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY package.json ./
COPY assets/ ./assets/
COPY seed/ ./seed/
EXPOSE 3000
ENTRYPOINT ["docker-entrypoint.sh"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3000/health',r=>{process.exit(r.statusCode===200?0:1)})"
CMD ["node", "dist/server.js"]
