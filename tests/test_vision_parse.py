from src.services.vision_parse import parse_batch_vision_response


def test_parse_batch_vision_response_single_page():
    descriptions = parse_batch_vision_response("hello world", [1])
    assert descriptions == ["hello world"]


def test_parse_batch_vision_response_sections():
    raw = "--- Page 2 ---\nsecond\n--- Page 1 ---\nfirst"
    descriptions = parse_batch_vision_response(raw, [1, 2])
    assert descriptions == ["first", "second"]
