#!/usr/bin/env python3
"""DuckDuckGo HTML search sidecar. Compose binds it to the WireGuard address only."""
from __future__ import annotations

import html as html_lib
import json
import os
import re
import sys
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

LISTEN_HOST = os.environ.get("DDG_LISTEN_HOST", "0.0.0.0")
LISTEN_PORT = int(os.environ.get("DDG_LISTEN_PORT", "8889"))
DDG_URL = os.environ.get("DDG_HTML_ENDPOINT", "https://html.duckduckgo.com/html/")
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36"
)
TIMEOUT_SEC = 15
MAX_RESULTS = 10

RESULT_A_RE = re.compile(
    r'<a[^>]*class="[^"]*\bresult__a\b[^"]*"[^>]*href="([^"]+)"[^>]*>(.*?)</a>',
    re.I | re.S,
)
SNIPPET_RE = re.compile(
    r'class="[^"]*\bresult__snippet\b[^"]*"[^>]*>(.*?)</(?:a|div|span)',
    re.I | re.S,
)
TAG_RE = re.compile(r"<[^>]+>")
SPACE_RE = re.compile(r"\s+")


def strip_tags(raw: str) -> str:
    text = TAG_RE.sub(" ", raw)
    text = html_lib.unescape(text)
    return SPACE_RE.sub(" ", text).strip()


def normalize_url(href: str) -> str:
    href = html_lib.unescape(href).strip()
    if href.startswith("//"):
        href = "https:" + href
    parsed = urllib.parse.urlparse(href)
    qs = urllib.parse.parse_qs(parsed.query)
    if "uddg" in qs and qs["uddg"]:
        return urllib.parse.unquote(qs["uddg"][0])
    return href


def parse_results(html_text: str, limit: int = MAX_RESULTS) -> list[dict]:
    hits: list[dict] = []
    seen: set[str] = set()
    for match in RESULT_A_RE.finditer(html_text):
        url = normalize_url(match.group(1))
        if not url.startswith("http"):
            continue
        key = url.rstrip("/").lower()
        if key in seen:
            continue
        seen.add(key)
        title = strip_tags(match.group(2)) or url
        window = html_text[match.end() : match.end() + 2000]
        sn_match = SNIPPET_RE.search(window)
        snippet = strip_tags(sn_match.group(1))[:400] if sn_match else ""
        hits.append({"title": title, "url": url, "content": snippet})
        if len(hits) >= limit:
            break
    return hits


def fetch_html(query: str) -> str:
    body = urllib.parse.urlencode({"q": query}).encode()
    req = urllib.request.Request(
        DDG_URL,
        data=body,
        method="POST",
        headers={
            "User-Agent": USER_AGENT,
            "Content-Type": "application/x-www-form-urlencoded",
            "Referer": "https://html.duckduckgo.com/",
            "Accept": "text/html,application/xhtml+xml",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
        },
    )
    with urllib.request.urlopen(req, timeout=TIMEOUT_SEC) as resp:
        return resp.read().decode("utf-8", "replace")


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args) -> None:
        sys.stderr.write("%s %s\n" % (self.address_string(), fmt % args))

    def _send_json(self, status: int, payload: dict) -> None:
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path in ("/health", "/healthz"):
            self._send_json(200, {"ok": True})
            return
        if parsed.path != "/search":
            self._send_json(404, {"error": "not found"})
            return
        query = (urllib.parse.parse_qs(parsed.query).get("q") or [""])[0].strip()
        self._search(query)

    def _search(self, query: str) -> None:
        if not query:
            self._send_json(400, {"error": "missing q", "results": []})
            return
        try:
            html_text = fetch_html(query)
            results = parse_results(html_text)
            self._send_json(200, {"results": results})
        except Exception as exc:  # noqa: BLE001 — keep the sidecar up on upstream errors
            sys.stderr.write("search failed: %s\n" % exc)
            self._send_json(502, {"error": str(exc)[:200], "results": []})


def main() -> None:
    server = ThreadingHTTPServer((LISTEN_HOST, LISTEN_PORT), Handler)
    print("ddg-html listening on %s:%s" % (LISTEN_HOST, LISTEN_PORT), flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
