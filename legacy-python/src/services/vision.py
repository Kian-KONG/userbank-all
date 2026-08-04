from __future__ import annotations

import httpx

from src.core.config import Settings
from src.services.vision_parse import parse_batch_vision_response
from src.services.vision_prompt import build_vision_prompt


class VisionService:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    async def describe_pages(
        self,
        pages: list[dict],
    ) -> list[str]:
        if not pages:
            return []

        content: list[dict] = [
            {"type": "text", "text": build_vision_prompt(len(pages))},
        ]
        for page in pages:
            page_number = int(page["page_number"])
            image_base64 = str(page["image_base64"])
            content.append({"type": "text", "text": f"--- Page {page_number} ---"})
            content.append(
                {
                    "type": "image_url",
                    "image_url": {"url": f"data:image/png;base64,{image_base64}"},
                }
            )

        timeout_s = max(30, self._settings.vision_request_timeout_ms / 1000)
        async with httpx.AsyncClient() as client:
            resp = await client.post(
                self._settings.llm_api_url,
                json={
                    "model": self._settings.qwen_vision_model,
                    "messages": [{"role": "user", "content": content}],
                    "max_tokens": min(20_000, max(8192, 8192 * len(pages))),
                },
                headers={
                    "Authorization": f"Bearer {self._settings.llm_api_key}",
                    "Content-Type": "application/json",
                },
                timeout=timeout_s,
            )
            if resp.is_error:
                body = resp.text.strip()
                raise RuntimeError(
                    f"Vision API HTTP {resp.status_code}: {body or resp.reason_phrase}"
                )

        raw = resp.json()["choices"][0]["message"]["content"]
        page_numbers = [int(page["page_number"]) for page in pages]
        return parse_batch_vision_response(raw, page_numbers)

    async def describe_pages_with_downgrade(
        self,
        pages: list[dict],
    ) -> list[str]:
        try:
            return await self.describe_pages(pages)
        except Exception as batch_error:
            if len(pages) <= 1:
                raise batch_error
            descriptions: list[str] = []
            for page in pages:
                try:
                    descriptions.extend(await self.describe_pages([page]))
                except Exception as page_error:
                    page_number = page.get("page_number")
                    raise RuntimeError(
                        f"Vision failed for page {page_number}: {page_error}"
                    ) from page_error
            return descriptions
