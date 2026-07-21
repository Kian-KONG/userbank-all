from fastapi import Depends

from src.core.config import Settings, settings as _settings
from src.services.qdrant import QdrantService
from src.services.embedding import EmbeddingService
from src.services.reranker import RerankerService
from src.services.vision import VisionService


def get_settings() -> Settings:
    return _settings


def get_qdrant(settings: Settings = Depends(get_settings)) -> QdrantService:
    return QdrantService(settings)


def get_embedding(settings: Settings = Depends(get_settings)) -> EmbeddingService:
    return EmbeddingService(settings)


def get_reranker(settings: Settings = Depends(get_settings)) -> RerankerService:
    return RerankerService(settings)


def get_vision(settings: Settings = Depends(get_settings)) -> VisionService:
    return VisionService(settings)
