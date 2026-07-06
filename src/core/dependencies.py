from collections.abc import AsyncGenerator

from fastapi import Depends

from src.core.config import Settings, settings as _settings
from src.services.qdrant import QdrantService
from src.services.embedding import EmbeddingService
from src.services.reranker import RerankerService
from src.services.mineru import MineruService
from src.services.deepread import DeepReadService


def get_settings() -> Settings:
    return _settings


def get_qdrant(settings: Settings = Depends(get_settings)) -> QdrantService:
    return QdrantService(settings)


def get_embedding(settings: Settings = Depends(get_settings)) -> EmbeddingService:
    return EmbeddingService(settings)


def get_reranker(settings: Settings = Depends(get_settings)) -> RerankerService:
    return RerankerService(settings)


def get_mineru(settings: Settings = Depends(get_settings)) -> MineruService:
    return MineruService(settings)


def get_deepread(settings: Settings = Depends(get_settings)) -> DeepReadService:
    return DeepReadService(settings)
