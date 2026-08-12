#!/usr/bin/env bash
# Download Qwen3-Embedding GGUF quants for A/B.
# Default: ModelScope for official F16/Q8; hf-mirror (curl) for community BF16/Q6_K.
#
# Usage:
#   ./scripts/download-embed-quants.sh              # modelscope + hf-mirror fallback
#   ./scripts/download-embed-quants.sh modelscope
#   ./scripts/download-embed-quants.sh hf-mirror
set -euo pipefail

SOURCE="${1:-${EMBED_DOWNLOAD_SOURCE:-modelscope}}"
LOCAL_DIR="${EMBED_MODEL_DIR:-$HOME/models}"
PIP_INDEX_URL="${PIP_INDEX_URL:-https://pypi.tuna.tsinghua.edu.cn/simple}"
HF_ENDPOINT="${HF_ENDPOINT:-https://hf-mirror.com}"

mkdir -p "$LOCAL_DIR"

pip_install() {
  if [[ -n "${PIP_INDEX_URL}" ]]; then
    python3 -m pip install -i "$PIP_INDEX_URL" "$@"
  else
    python3 -m pip install "$@"
  fi
}

file_ok() {
  local path="$1"
  local min_bytes="$2"
  [[ -f "$path" ]] || return 1
  local sz
  sz=$(stat -f%z "$path" 2>/dev/null || stat -c%s "$path" 2>/dev/null || echo 0)
  [[ "$sz" -ge "$min_bytes" ]]
}

download_modelscope() {
  local repo="$1"
  local filename="$2"
  local target="$LOCAL_DIR/$filename"
  echo "ModelScope: $repo / $filename"
  python3 -m pip show modelscope >/dev/null 2>&1 || pip_install -U modelscope
  python3 - <<PY
from modelscope.hub.file_download import model_file_download
path = model_file_download(model_id="${repo}", file_path="${filename}", cache_dir=None, local_dir="${LOCAL_DIR}")
print("downloaded:", path)
PY
}

# Direct curl against hf-mirror resolve URL (avoids HF xet CDN timeouts).
download_hf_mirror_curl() {
  local repo="$1"
  local filename="$2"
  local target="$LOCAL_DIR/$filename"
  local url="${HF_ENDPOINT%/}/${repo}/resolve/main/${filename}"
  echo "hf-mirror curl: $url"
  curl -fL --retry 8 --retry-delay 2 --retry-all-errors \
    -C - -o "$target" "$url"
}

ensure_file() {
  local tag="$1"
  local repo="$2"
  local filename="$3"
  local min_bytes="$4"
  local target="$LOCAL_DIR/$filename"

  if file_ok "$target" "$min_bytes"; then
    echo "已存在可用: $target ($(du -h "$target" | awk '{print $1}'))"
    return 0
  fi
  if [[ -f "$target" ]]; then
    echo "WARN: $target 不完整 ($(du -h "$target" | awk '{print $1}'))，继续续传/重下"
  fi

  case "$SOURCE" in
    modelscope)
      if [[ "$repo" == Qwen/* ]]; then
        download_modelscope "$repo" "$filename" || true
      fi
      if ! file_ok "$target" "$min_bytes"; then
        echo "ModelScope 无完整文件，回退 hf-mirror curl: $filename"
        download_hf_mirror_curl "$repo" "$filename" || true
      fi
      ;;
    hf-mirror|huggingface|hf)
      download_hf_mirror_curl "$repo" "$filename" || true
      ;;
    *)
      echo "用法: $0 [modelscope|hf-mirror]" >&2
      exit 1
      ;;
  esac

  if file_ok "$target" "$min_bytes"; then
    echo "完成 [$tag]: $target ($(du -h "$target" | awk '{print $1}'))"
  else
    echo "FAIL [$tag]: $target 仍不可用" >&2
    return 1
  fi
}

echo "SOURCE=$SOURCE  LOCAL_DIR=$LOCAL_DIR"
echo

# Prefer existing BF16 as high-precision ref; otherwise pull official F16 from ModelScope.
if file_ok "$LOCAL_DIR/Qwen3-Embedding-0.6B-BF16.gguf" 1000000000; then
  echo "已有 BF16，跳过官方 F16"
else
  ensure_file f16  "Qwen/Qwen3-Embedding-0.6B-GGUF" "Qwen3-Embedding-0.6B-f16.gguf" 1000000000 || true
  ensure_file bf16 "PeterAM4/Qwen3-Embedding-0.6B-GGUF" "Qwen3-Embedding-0.6B-BF16.gguf" 1000000000 || true
fi

ensure_file q8   "Qwen/Qwen3-Embedding-0.6B-GGUF" "Qwen3-Embedding-0.6B-Q8_0.gguf" 500000000 || true
ensure_file q6k  "PeterAM4/Qwen3-Embedding-0.6B-GGUF" "Qwen3-Embedding-0.6B-Q6_K.gguf" 450000000 || \
  ensure_file q6k "batiai/Qwen3-Embedding-0.6B-GGUF" "Qwen3-Embedding-0.6B-Q6_K.gguf" 450000000 || true

echo
echo "当前 embedding GGUF:"
ls -lah "$LOCAL_DIR"/Qwen3-Embedding-0.6B*.gguf 2>/dev/null || true
