#!/bin/sh
set -e

# Bind-mounted ./data may be owned by root on the host; ensure the app user can write
# knowledge page images and other local blobs when OSS is not configured.
mkdir -p /app/data/knowledge /app/data/avatars
chown -R app:app /app/data

exec runuser -u app -- "$@"
