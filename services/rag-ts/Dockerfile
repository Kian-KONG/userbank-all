ARG NODE_IMAGE_REF=docker.io/library/node:24.11.1-bookworm-slim
FROM ${NODE_IMAGE_REF} AS dependencies

WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

FROM dependencies AS builder
COPY tsconfig.json ./
COPY src/ ./src/
RUN npm run build

FROM ${NODE_IMAGE_REF} AS runner

ARG GIT_SHA=unknown
ARG BUILD_TIME=unknown

WORKDIR /app
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8760 \
    TABLES_DIR=/app/data/tables \
    APP_GIT_SHA=${GIT_SHA} \
    APP_BUILD_TIME=${BUILD_TIME}

RUN groupadd --system app \
    && useradd --system --gid app --create-home --home-dir /home/app app \
    && mkdir -p /app/data/tables \
    && chown -R app:app /app/data

COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev
COPY --from=builder /app/dist ./dist

USER app
EXPOSE 8760
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8760/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "dist/server.js"]
