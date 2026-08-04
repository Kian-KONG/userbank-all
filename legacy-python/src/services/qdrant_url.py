"""Qdrant URL helpers."""

from urllib.parse import urlparse, urlunparse


def normalize_qdrant_url(url: str) -> str:
    """Use IPv4 loopback — on macOS, localhost often resolves to ::1 first, which
    Docker-published Qdrant may reject with HTTP 503 and an empty body."""
    parsed = urlparse(url)
    host = parsed.hostname
    if host in ("localhost", "::1"):
        port = parsed.port or 6333
        return urlunparse(parsed._replace(netloc=f"127.0.0.1:{port}"))
    return url
