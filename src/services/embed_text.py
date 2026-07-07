"""Prepare text for embedding APIs with per-input token limits."""

EMBED_INPUT_TOKEN_LIMIT = 8192
# Clip below the API hard limit — tokenizer estimates can undershoot.
EMBED_SAFE_TOKEN_LIMIT = 7680

# text-embedding-v3/v4: max 10 strings per request when input is a list.
EMBED_MAX_BATCH_SIZE = 10

# Minimum non-empty length after clipping (API lower bound).
EMBED_MIN_INPUT_CHARS = 1


def estimate_tokens(text: str) -> int:
    """Rough token count for mixed CJK/Latin (no external tokenizer)."""
    tokens = 0.0
    for ch in text:
        if "\u4e00" <= ch <= "\u9fff":
            tokens += 1.0
        elif ch.isspace():
            continue
        else:
            tokens += 0.25
    return max(1, int(tokens + 0.5))


def clip_to_token_budget(
    text: str,
    max_tokens: int = EMBED_SAFE_TOKEN_LIMIT,
) -> str:
    """Return a prefix of *text* that fits within *max_tokens* (full text stored elsewhere)."""
    stripped = text.strip()
    if not stripped:
        return ""
    if estimate_tokens(stripped) <= max_tokens:
        return stripped

    # Grow a prefix until we hit the budget (linear scan; paragraphs are usually small).
    lo, hi = EMBED_MIN_INPUT_CHARS, len(stripped)
    best = stripped[:EMBED_MIN_INPUT_CHARS]
    while lo <= hi:
        mid = (lo + hi) // 2
        candidate = stripped[:mid].rstrip()
        if not candidate:
            break
        if estimate_tokens(candidate) <= max_tokens:
            best = candidate
            lo = mid + 1
        else:
            hi = mid - 1

    return best if best else stripped[:EMBED_MIN_INPUT_CHARS]
