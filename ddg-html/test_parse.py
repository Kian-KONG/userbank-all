#!/usr/bin/env python3
from server import parse_results

HTML = """
<h2 class="result__title">
  <a rel="nofollow" class="result__a" href="https://www.xiaomiev.com/skynomad/n90">小米澎程N90 Max</a>
</h2>
<a class="result__snippet" href="https://www.xiaomiev.com/skynomad/n90">小米第二款汽车系列 SkyNomad</a>
<h2 class="result__title">
  <a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fbaike.baidu.com%2Fitem%2F%E5%B0%8F%E7%B1%B3%E6%BE%8E%E7%A8%8B">百度百科</a>
</h2>
<div class="result__snippet">小米澎程系列</div>
"""

hits = parse_results(HTML, 10)
assert len(hits) == 2, hits
assert hits[0]["url"] == "https://www.xiaomiev.com/skynomad/n90"
assert "澎程" in hits[0]["title"]
assert hits[1]["url"] == "https://baike.baidu.com/item/小米澎程" or "baike.baidu.com" in hits[1]["url"]
print("ok", [h["url"] for h in hits])
