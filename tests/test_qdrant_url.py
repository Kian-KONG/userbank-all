from src.services.qdrant_url import normalize_qdrant_url


def test_normalize_localhost_to_ipv4():
    assert normalize_qdrant_url("http://localhost:6333") == "http://127.0.0.1:6333"


def test_normalize_ipv6_loopback_to_ipv4():
    assert normalize_qdrant_url("http://[::1]:6333") == "http://127.0.0.1:6333"


def test_passthrough_other_hosts():
    assert normalize_qdrant_url("http://qdrant:6333") == "http://qdrant:6333"
