#!/usr/bin/env bash
# Download Candle HF snapshot for userbank-rag (Qwen3-Embedding-0.6B).
# Prefer the canonical script in the sibling repo when present.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
RAG_SCRIPT="${ROOT}/../userbank-rag/scripts/download-embed-model.sh"
SOURCE="${1:-${EMBED_DOWNLOAD_SOURCE:-modelscope}}"

if [[ -x "$RAG_SCRIPT" || -f "$RAG_SCRIPT" ]]; then
  exec bash "$RAG_SCRIPT" "$SOURCE"
fi

# Fallback when userbank-rag is not checked out next to this repo.
MODEL_ID="${EMBED_MODEL_ID:-Qwen/Qwen3-Embedding-0.6B}"
MODEL_NAME="${EMBED_MODEL_NAME:-Qwen3-Embedding-0.6B}"
LOCAL_PARENT="${EMBED_MODEL_DIR:-${ROOT}/models}"
TARGET="${LOCAL_PARENT%/}/${MODEL_NAME}"
PIP_INDEX_URL="${PIP_INDEX_URL:-https://pypi.tuna.tsinghua.edu.cn/simple}"
HF_ENDPOINT="${HF_ENDPOINT:-https://hf-mirror.com}"

mkdir -p "$LOCAL_PARENT"

snapshot_ok() {
  [[ -f "$TARGET/config.json" && -f "$TARGET/tokenizer.json" ]] || return 1
  compgen -G "$TARGET"'/*.safetensors' >/dev/null
}

pip_install() {
  if [[ -n "${PIP_INDEX_URL}" ]]; then
    python3 -m pip install -i "$PIP_INDEX_URL" "$@"
  else
    python3 -m pip install "$@"
  fi
}

if snapshot_ok; then
  echo "已存在可用 Candle 快照: $TARGET"
  exit 0
fi

case "$SOURCE" in
  modelscope)
    python3 -m pip show modelscope >/dev/null 2>&1 || pip_install -U modelscope
    python3 - <<PY
from modelscope.hub.snapshot_download import snapshot_download
print(snapshot_download("${MODEL_ID}", local_dir="${TARGET}"))
PY
    ;;
  hf-mirror|huggingface|hf)
    export HF_ENDPOINT
    python3 -m pip show huggingface_hub >/dev/null 2>&1 || pip_install -U "huggingface_hub[cli]"
    python3 - <<PY
from huggingface_hub import snapshot_download
print(snapshot_download(repo_id="${MODEL_ID}", local_dir="${TARGET}", local_dir_use_symlinks=False))
PY
    ;;
  *)
    echo "用法: $0 [modelscope|hf-mirror]" >&2
    exit 1
    ;;
esac

snapshot_ok || { echo "缺少 safetensors 快照: $TARGET" >&2; exit 1; }
echo "完成: $TARGET"
echo "设置 EMBED_BACKEND=candle EMBED_MODEL_PATH=$TARGET"
