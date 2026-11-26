from src.services.embed_text import (
    EMBED_SAFE_TOKEN_LIMIT,
    clip_to_token_budget,
    estimate_tokens,
)


def test_estimate_tokens_cjk_heavy():
    assert estimate_tokens("中文测试") >= 4


def test_clip_short_text_unchanged():
    text = "Short paragraph for embedding."
    assert clip_to_token_budget(text) == text


def test_clip_long_text_within_budget():
    long_cjk = "测" * 20_000
    clipped = clip_to_token_budget(long_cjk)
    assert clipped
    assert len(clipped) < len(long_cjk)
    assert estimate_tokens(clipped) <= EMBED_SAFE_TOKEN_LIMIT


def test_clip_empty_returns_empty():
    assert clip_to_token_budget("   ") == ""
