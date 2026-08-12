#!/usr/bin/env bash
# 下载官方 Q8_0 GGUF（线上 RAG 与本机 ingest 共用，勿换量化）。
# 默认: Qwen3-Embedding-0.6B-Q8_0.gguf → ~/models/
set -euo pipefail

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
  if ! command -v modelscope >/dev/null 2>&1; then
    pip_install -U modelscope
  fi
  modelscope download \
    "$MODEL_ID" \
    "$FILENAME" \
    --local-dir "$LOCAL_DIR"
  ;;

  hf-mirror)
  echo "从 hf-mirror 下载 $MODEL_ID / $FILENAME ..."
  export HF_ENDPOINT="${HF_ENDPOINT:-https://hf-mirror.com}"
  if ! command -v huggingface-cli >/dev/null 2>&1; then
    pip_install -U "huggingface_hub[cli]"
  fi
  huggingface-cli download \
    --resume-download \
    "$MODEL_ID" \
    "$FILENAME" \
    --local-dir "$LOCAL_DIR" \
    --local-dir-use-symlinks False
  ;;

  *)
  echo "用法: $0 [modelscope|hf-mirror]"
  echo "  环境变量:"
  echo "    EMBED_MODEL_DIR   默认 ~/models"
  echo "    EMBED_GGUF_FILE   默认 Qwen3-Embedding-0.6B-Q8_0.gguf"
  exit 1
  ;;
esac

if [[ -f "$TARGET" ]]; then
  echo "完成: $TARGET ($(du -h "$TARGET" | awk '{print $1}'))"
  echo "设置 EMBED_MODEL_PATH=$TARGET"
else
  echo "未找到 $TARGET，请检查 ModelScope/HF 上文件名是否一致" >&2
  exit 1
fi
