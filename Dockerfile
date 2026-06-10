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
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY tsconfig.json ./
COPY src/ ./src/
RUN npm run build

ARG TARGETPLATFORM
FROM --platform=${TARGETPLATFORM} ${NODE_IMAGE_REF} AS runner
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    chromium \
    fonts-noto-color-emoji \
    fonts-liberation \
  && rm -rf /var/lib/apt/lists/*
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium
RUN groupadd --system app && useradd --system --gid app --create-home --home-dir /home/app app
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY package.json ./
COPY seed/ ./seed/
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3000/health',r=>{process.exit(r.statusCode===200?0:1)})"
CMD ["node", "dist/server.js"]
