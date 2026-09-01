ARG BASE_REGISTRY=docker.io
# Pin base image versions to avoid drift; override at build time if needed.
ARG NODE_VERSION=20.19.0-alpine
ARG NGINX_VERSION=1.27.5-alpine
ARG TARGETPLATFORM
FROM --platform=${TARGETPLATFORM} ${BASE_REGISTRY}/library/node:${NODE_VERSION} AS builder

ARG VITE_API_BASE_URL=/api
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}

ARG VITE_LOGTO_ENDPOINT=/logto
ENV VITE_LOGTO_ENDPOINT=${VITE_LOGTO_ENDPOINT}

ARG VITE_LOGTO_APP_ID=logto-app-id
ENV VITE_LOGTO_APP_ID=${VITE_LOGTO_APP_ID}

ARG VITE_LOGTO_REDIRECT=https://www.userbank.tech/callback
ENV VITE_LOGTO_REDIRECT=${VITE_LOGTO_REDIRECT}

ARG VITE_LOGTO_POST_LOGOUT_REDIRECT=https://www.userbank.tech
ENV VITE_LOGTO_POST_LOGOUT_REDIRECT=${VITE_LOGTO_POST_LOGOUT_REDIRECT}

ARG VITE_LOGTO_RESOURCE=
ENV VITE_LOGTO_RESOURCE=${VITE_LOGTO_RESOURCE}

ARG VITE_LOGTO_ORGANIZATION_ID=
ENV VITE_LOGTO_ORGANIZATION_ID=${VITE_LOGTO_ORGANIZATION_ID}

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
COPY . .
RUN npm run build

ARG TARGETPLATFORM
FROM --platform=${TARGETPLATFORM} ${BASE_REGISTRY}/library/nginx:${NGINX_VERSION} AS runner
COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
