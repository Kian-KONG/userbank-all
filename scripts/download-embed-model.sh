#!/usr/bin/env bash
# Download Qwen3-Embedding-0.6B HF snapshot for Candle (config + tokenizer + safetensors).
# Not GGUF — llama.cpp GGUF cannot be loaded by the Rust Candle backend.
#
# Usage:
#   ./scripts/download-embed-model.sh [modelscope|hf-mirror]
#
# Env:
#   EMBED_MODEL_DIR   parent dir (default: $HOME/models)
#   EMBED_MODEL_NAME  snapshot folder name (default: Qwen3-Embedding-0.6B)
#   EMBED_MODEL_ID    hub id (default: Qwen/Qwen3-Embedding-0.6B)
#   HF_ENDPOINT       hf-mirror base (default: https://hf-mirror.com)
#   PIP_INDEX_URL     pip mirror (default: Tsinghua)
set -euo pipefail

SOURCE="${1:-${EMBED_DOWNLOAD_SOURCE:-modelscope}}"
MODEL_ID="${EMBED_MODEL_ID:-Qwen/Qwen3-Embedding-0.6B}"
MODEL_NAME="${EMBED_MODEL_NAME:-Qwen3-Embedding-0.6B}"
LOCAL_PARENT="${EMBED_MODEL_DIR:-$HOME/models}"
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
  ls -lh "$TARGET" | head -20
  exit 0
fi

case "$SOURCE" in
  modelscope)
    echo "从 ModelScope 下载 $MODEL_ID -> $TARGET ..."
    python3 -m pip show modelscope >/dev/null 2>&1 || pip_install -U modelscope
    python3 - <<PY
from modelscope.hub.snapshot_download import snapshot_download
path = snapshot_download("${MODEL_ID}", local_dir="${TARGET}")
print("downloaded:", path)
PY
    ;;

  hf-mirror|huggingface|hf)
    echo "从 HF mirror ($HF_ENDPOINT) 下载 $MODEL_ID -> $TARGET ..."
    export HF_ENDPOINT
    python3 -m pip show huggingface_hub >/dev/null 2>&1 || pip_install -U "huggingface_hub[cli]"
    python3 - <<PY
from huggingface_hub import snapshot_download
path = snapshot_download(
    repo_id="${MODEL_ID}",
    local_dir="${TARGET}",
    local_dir_use_symlinks=False,
)
print("downloaded:", path)
PY
    ;;

  *)
    echo "用法: $0 [modelscope|hf-mirror]" >&2
    echo "  EMBED_MODEL_DIR=$LOCAL_PARENT" >&2
    echo "  EMBED_MODEL_NAME=$MODEL_NAME" >&2
    echo "  EMBED_MODEL_ID=$MODEL_ID" >&2
    exit 1
    ;;
esac

if ! snapshot_ok; then
  echo "下载后仍缺少 config.json / tokenizer.json / *.safetensors: $TARGET" >&2
  ls -la "$TARGET" >&2 || true
  exit 1
fi

echo "完成: $TARGET ($(du -sh "$TARGET" | awk '{print $1}'))"
echo "本地/生产请设置:"
echo "  EMBED_BACKEND=candle"
echo "  EMBED_MODEL_PATH=$TARGET   # 容器内通常为 /models/${MODEL_NAME}"
echo "  EMBED_DEVICE=auto         # Mac Metal / GPU CUDA / 否则 CPU"
