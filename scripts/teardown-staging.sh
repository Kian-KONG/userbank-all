#!/usr/bin/env bash
set -euo pipefail
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"

docker compose --env-file .env.staging -f docker-compose.stag.yml down --remove-orphans
echo "Staging teardown complete."
