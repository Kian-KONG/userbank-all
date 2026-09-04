def classify_evidence(results: list[dict]) -> str:
    """System evidence label. Not model self-reported confidence.

    abstain: nothing survived the score gates
    low_evidence: a single surviving hit
    grounded: two or more hits
    """
    if not results:
        return "abstain"
    if len(results) == 1:
        return "low_evidence"
    return "grounded"
