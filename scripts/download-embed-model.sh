#!/usr/bin/env bash
# Download Qwen3-Embedding GGUF for userbank-rag (Python llama-cpp).
# Prefers sibling userbank-rag script when present.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
RAG_SCRIPT="${ROOT}/../userbank-rag/scripts/download-embed-model.sh"

if [[ -x "$RAG_SCRIPT" ]] || [[ -f "$RAG_SCRIPT" ]]; then
  exec bash "$RAG_SCRIPT" "$@"
fi

# Fallback when userbank-rag is not checked out next to this repo.
MODEL_ID="Qwen/Qwen3-Embedding-0.6B-GGUF"
FILENAME="${EMBED_GGUF_FILE:-Qwen3-Embedding-0.6B-Q8_0.gguf}"
LOCAL_DIR="${EMBED_MODEL_DIR:-$HOME/models}"
SOURCE="${1:-${EMBED_DOWNLOAD_SOURCE:-modelscope}}"
PIP_INDEX_URL="${PIP_INDEX_URL:-https://pypi.tuna.tsinghua.edu.cn/simple}"

mkdir -p "$LOCAL_DIR"
TARGET="$LOCAL_DIR/$FILENAME"

pip_install() {
  if [[ -n "${PIP_INDEX_URL}" ]]; then
    python3 -m pip install -i "$PIP_INDEX_URL" "$@"
  else
    python3 -m pip install "$@"
  fi
}

if [[ -f "$TARGET" ]]; then
  echo "已存在: $TARGET"
  exit 0
fi

case "$SOURCE" in
  modelscope)
    echo "从 ModelScope 下载 $MODEL_ID / $FILENAME ..."
    python3 -m pip show modelscope >/dev/null 2>&1 || pip_install -U modelscope
    modelscope download "$MODEL_ID" "$FILENAME" --local-dir "$LOCAL_DIR"
    ;;
  hf-mirror|huggingface|hf)
    echo "从 hf-mirror 下载 $MODEL_ID / $FILENAME ..."
    export HF_ENDPOINT="${HF_ENDPOINT:-https://hf-mirror.com}"
    python3 -m pip show huggingface_hub >/dev/null 2>&1 || pip_install -U "huggingface_hub[cli]"
    huggingface-cli download --resume-download "$MODEL_ID" "$FILENAME" \
      --local-dir "$LOCAL_DIR" --local-dir-use-symlinks False
    ;;
  *)
    echo "用法: $0 [modelscope|hf-mirror]" >&2
    exit 1
    ;;
esac

[[ -f "$TARGET" ]] || { echo "未找到 $TARGET" >&2; exit 1; }
echo "完成: $TARGET"
echo "设置 EMBED_MODEL_PATH=$TARGET"
