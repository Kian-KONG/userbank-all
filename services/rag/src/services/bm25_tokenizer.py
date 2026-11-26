import re

# CJK unified ideographs + extensions; hiragana/katakana for mixed JP text.
_CJK_CHAR = (
    r"[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff"
    r"\u3040-\u309f\u30a0-\u30ff]"
)
# Latin letters and digits as contiguous word tokens.
_LATIN_WORD = r"[A-Za-z0-9]+"

_TOKEN_PATTERN = re.compile(f"{_CJK_CHAR}|{_LATIN_WORD}")


def tokenize(text: str) -> list[str]:
    """Tokenize mixed Chinese/English text for BM25.

    CJK characters become individual tokens; Latin/digit runs stay as words.
    Whitespace and punctuation are ignored (same effective behavior as split()
    for English prose, but CJK no longer collapses to one blob).
    """
    if not text:
        return []
    return _TOKEN_PATTERN.findall(text)
