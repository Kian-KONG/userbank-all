#!/usr/bin/env python3
"""Compare Qwen3-Embedding GGUF quants: BF16/F16 vs Q8_0 vs Q6_K (llama-cpp-python).

All backends share the same prepare_text / L2 / truncate post-process.
Baseline = highest-precision file found (BF16 preferred, else F16).

Usage:
  python3 scripts/ab_embed_quants.py
  EMBED_MODEL_DIR=~/models python3 scripts/ab_embed_quants.py
"""

from __future__ import annotations

import json
import math
import os
import sys
import time
from pathlib import Path

EOS_TOKEN = "<|endoftext|>"
DEFAULT_INSTRUCTION = (
    "Given a web search query, retrieve relevant passages that answer the query"
)

FIXTURES: list[tuple[str, str]] = [
    ("hello", "document"),
    ("智能家居温控系统如何降低能耗？", "query"),
    (
        "The installer commissioned the heat pump, verified flow temperatures, "
        "and left a laminated quick-start card for the homeowner.",
        "document",
    ),
    (
        "What maintenance interval does the buffer tank filter require in a "
        "detached family home with seasonal heating cycles?",
        "query",
    ),
    (
        "Hans prefers clear cost breakdowns and real-world examples before "
        "approving a retrofit. Opaque sales language quickly erodes trust.",
        "document",
    ),
]


def prepare_text(text: str, input_type: str, instruction: str = DEFAULT_INSTRUCTION) -> str:
    if input_type == "query":
        body = f"Instruct: {instruction}\nQuery: {text}"
    else:
        body = text
    if not body.endswith(EOS_TOKEN):
        body = f"{body}{EOS_TOKEN}"
    return body


def l2_normalize(vector: list[float]) -> list[float]:
    norm = math.sqrt(sum(v * v for v in vector))
    if norm == 0.0:
        return list(vector)
    return [v / norm for v in vector]


def truncate_dim(vector: list[float], dimension: int) -> list[float]:
    if len(vector) < dimension:
        raise ValueError(f"dim {len(vector)} < {dimension}")
    return vector[:dimension]


def cosine(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return dot / (na * nb)


def abs_stats(a: list[float], b: list[float]) -> tuple[float, float]:
    diffs = [abs(x - y) for x, y in zip(a, b)]
    return sum(diffs) / len(diffs), max(diffs)


def die(msg: str) -> None:
    print(f"ERROR: {msg}", file=sys.stderr)
    sys.exit(1)


def resolve_models(model_dir: Path) -> tuple[dict[str, Path], str]:
    candidates = {
        "bf16": [
            "Qwen3-Embedding-0.6B-BF16.gguf",
            "Qwen3-Embedding-0.6B-bf16.gguf",
        ],
        "f16": [
            "Qwen3-Embedding-0.6B-f16.gguf",
            "Qwen3-Embedding-0.6B-F16.gguf",
        ],
        "q8": [
            "Qwen3-Embedding-0.6B-Q8_0.gguf",
        ],
        "q6k": [
            "Qwen3-Embedding-0.6B-Q6_K.gguf",
            "Qwen3-Embedding-0.6B-Q6_K_M.gguf",
        ],
    }
    found: dict[str, Path] = {}
    for tag, names in candidates.items():
        for name in names:
            path = model_dir / name
            if path.is_file():
                found[tag] = path
                break
    if "bf16" in found:
        return found, "bf16"
    if "f16" in found:
        return found, "f16"
    return found, ""


def load_llama(path: Path, n_ctx: int, n_threads: int, n_gpu_layers: int):
    try:
        import llama_cpp
        from llama_cpp import Llama
    except ImportError:
        die(
            "llama-cpp-python missing.\n"
            f"  python={sys.executable}\n"
            "  pip install 'llama-cpp-python>=0.3.9'"
        )
    print(f"Loading {path.name} ...")
    t0 = time.perf_counter()
    llm = Llama(
        model_path=str(path),
        embedding=True,
        pooling_type=llama_cpp.LLAMA_POOLING_TYPE_LAST,
        n_ctx=n_ctx,
        n_batch=n_ctx,
        n_threads=n_threads,
        n_gpu_layers=n_gpu_layers,
        verbose=False,
    )
    print(f"  ready in {time.perf_counter() - t0:.1f}s")
    return llm


def embed_one(llm, text: str, input_type: str, instruction: str, dimension: int) -> tuple[list[float], float]:
    prepared = prepare_text(text, input_type, instruction)
    t0 = time.perf_counter()
    result = llm.create_embedding([prepared])
    elapsed = time.perf_counter() - t0
    items = result.get("data") or []
    if not items:
        die("empty embedding response")
    emb = items[0].get("embedding")
    if not isinstance(emb, list):
        die("missing embedding vector")
    return truncate_dim(l2_normalize(emb), dimension), elapsed


def main() -> None:
    model_dir = Path(os.path.expanduser(os.environ.get("EMBED_MODEL_DIR", "~/models"))).resolve()
    dimension = int(os.environ.get("VECTOR_DIMENSION", "1024"))
    instruction = os.environ.get("QWEN3_EMBED_INSTRUCTION", DEFAULT_INSTRUCTION)
    n_ctx = int(os.environ.get("EMBED_N_CTX", "8192"))
    n_threads = int(os.environ.get("EMBED_N_THREADS", "4"))
    n_gpu_layers = int(os.environ.get("EMBED_N_GPU_LAYERS", "-1"))

    found, ref_tag = resolve_models(model_dir)
    if not ref_tag:
        die(
            f"No BF16/F16 GGUF in {model_dir}.\n"
            "  Run: bash scripts/download-embed-quants.sh hf-mirror"
        )
    for need in ("q8", "q6k"):
        if need not in found:
            die(
                f"Missing {need} GGUF in {model_dir}.\n"
                "  Run: bash scripts/download-embed-quants.sh hf-mirror"
            )

    ordered = []
    for t in (ref_tag, "q8", "q6k"):
        if t not in ordered:
            ordered.append(t)

    print("=== Embed quant A/B (llama.cpp) ===")
    print(f"model_dir = {model_dir}")
    print(f"python    = {sys.executable}")
    print(f"ref       = {ref_tag} -> {found[ref_tag].name}")
    for t in ordered:
        print(f"  {t:4} {found[t].name} ({found[t].stat().st_size / 1e6:.0f} MB)")
    print()

    models = {t: load_llama(found[t], n_ctx, n_threads, n_gpu_layers) for t in ordered}

    rows = []
    print(f"{'#':<3} {'type':<8} {'text':<40} {'cos_q8':>8} {'cos_q6k':>8} {'t_ref':>8} {'t_q8':>8} {'t_q6k':>8}")
    for i, (text, input_type) in enumerate(FIXTURES):
        label = text if len(text) <= 38 else text[:35] + "..."
        vecs = {}
        times = {}
        for t in ordered:
            vecs[t], times[t] = embed_one(
                models[t], text, input_type, instruction, dimension
            )
        cos_q8 = cosine(vecs[ref_tag], vecs["q8"])
        cos_q6 = cosine(vecs[ref_tag], vecs["q6k"])
        cos_q8_q6 = cosine(vecs["q8"], vecs["q6k"])
        mean_q8, max_q8 = abs_stats(vecs[ref_tag], vecs["q8"])
        mean_q6, max_q6 = abs_stats(vecs[ref_tag], vecs["q6k"])
        row = {
            "index": i,
            "input_type": input_type,
            "text": text,
            "cosine_ref_q8": cos_q8,
            "cosine_ref_q6k": cos_q6,
            "cosine_q8_q6k": cos_q8_q6,
            "mean_abs_ref_q8": mean_q8,
            "max_abs_ref_q8": max_q8,
            "mean_abs_ref_q6k": mean_q6,
            "max_abs_ref_q6k": max_q6,
            "latency_s": {t: times[t] for t in ordered},
        }
        rows.append(row)
        print(
            f"{i+1:<3} {input_type:<8} {label:<40} "
            f"{cos_q8:8.6f} {cos_q6:8.6f} "
            f"{times[ref_tag]*1000:7.1f}ms {times['q8']*1000:7.1f}ms {times['q6k']*1000:7.1f}ms"
        )

    def avg(key: str) -> float:
        return sum(r[key] for r in rows) / len(rows)

    print()
    print("--- summary (vs reference) ---")
    print(f"ref quant              = {ref_tag}")
    print(f"cosine ref↔Q8  mean/min/max = {avg('cosine_ref_q8'):.6f} / {min(r['cosine_ref_q8'] for r in rows):.6f} / {max(r['cosine_ref_q8'] for r in rows):.6f}")
    print(f"cosine ref↔Q6K mean/min/max = {avg('cosine_ref_q6k'):.6f} / {min(r['cosine_ref_q6k'] for r in rows):.6f} / {max(r['cosine_ref_q6k'] for r in rows):.6f}")
    print(f"cosine Q8↔Q6K  mean         = {avg('cosine_q8_q6k'):.6f}")
    for t in ordered:
        lat = [r["latency_s"][t] for r in rows]
        print(f"latency {t:4} mean = {sum(lat)/len(lat)*1000:.1f} ms")

    out = os.environ.get("AB_EMBED_QUANTS_OUT", "").strip()
    if not out:
        out = str(Path(__file__).resolve().parents[1] / "output" / "ab_embed_quants.json")
    path = Path(out).expanduser()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(
            {
                "ref": ref_tag,
                "models": {t: str(found[t]) for t in ordered},
                "fixtures": rows,
            },
            indent=2,
            ensure_ascii=False,
        )
        + "\n",
        encoding="utf-8",
    )
    print(f"wrote {path}")


if __name__ == "__main__":
    main()
