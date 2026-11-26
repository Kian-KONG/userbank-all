import secrets

from fastapi import Depends, Header, HTTPException

from src.core.config import Settings
from src.core.dependencies import get_settings


def verify_rag_secret(
    x_rag_secret: str | None = Header(default=None, alias="X-RAG-Secret"),
    settings: Settings = Depends(get_settings),
) -> None:
    if not settings.rag_internal_secret:
        return
    if not secrets.compare_digest(x_rag_secret or "", settings.rag_internal_secret):
        raise HTTPException(status_code=401, detail="Unauthorized")
