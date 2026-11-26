# Qwen3-Reranker: scores in (0.3, 0.5] are gray-zone; >0.5 is generally relevant.
GROUNDED_QUALITY_MIN = 0.5


def quality_score(hit: dict) -> float | None:
    """Quality for evidence labels: rerank score if reranked, else cosine dense_score.

    Never treat RRF `score` as quality.
    """
    if hit.get("reranked"):
        score = hit.get("score")
        return float(score) if score is not None else None
    dense = hit.get("dense_score")
    return float(dense) if dense is not None else None


def classify_evidence(results: list[dict]) -> str:
    """System evidence label. Not model self-reported confidence.

    abstain: nothing survived the score gates
    low_evidence: a single surviving hit, or max quality < GROUNDED_QUALITY_MIN
    grounded: two or more hits and max quality >= GROUNDED_QUALITY_MIN
    """
    if not results:
        return "abstain"
    qualities = [q for row in results if (q := quality_score(row)) is not None]
    max_quality = max(qualities) if qualities else 0.0
    if len(results) >= 2 and max_quality >= GROUNDED_QUALITY_MIN:
        return "grounded"
    return "low_evidence"
