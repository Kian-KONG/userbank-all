#!/usr/bin/env bash
set -euo pipefail
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"

echo "Stopping staging API container..."
docker compose -p userbank-stag -f docker-compose.stag.yml down --remove-orphans 2>/dev/null || true

echo "Removing staging nginx config..."
docker compose -p userbank-prod -f docker-compose.prod.yml exec -T nginx rm -f /etc/nginx/conf.d/staging-spa.conf 2>/dev/null || true

echo "Removing staging SPA files..."
docker compose -p userbank-prod -f docker-compose.prod.yml exec -T nginx rm -rf /usr/share/nginx/html/staging 2>/dev/null || true

echo "Reloading nginx..."
docker compose -p userbank-prod -f docker-compose.prod.yml exec -T nginx nginx -s reload

echo "Staging teardown complete."
