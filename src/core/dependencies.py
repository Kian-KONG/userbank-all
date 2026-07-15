from collections.abc import AsyncGenerator

from fastapi import Depends

from src.core.config import Settings, settings as _settings
from src.services.qdrant import QdrantService
from src.services.embedding import EmbeddingService
from src.services.reranker import RerankerService
from src.services.mineru import MineruService
from src.services.deepread import DeepReadService
from src.services.bm25 import Bm25Service
from src.services.corpus_indexer import CorpusIndexerService
from src.services.vision import VisionService

_bm25_service: Bm25Service | None = None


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


def get_mineru(settings: Settings = Depends(get_settings)) -> MineruService:
    return MineruService(settings)


def get_deepread(settings: Settings = Depends(get_settings)) -> DeepReadService:
    return DeepReadService(settings)


def get_bm25(qdrant: QdrantService = Depends(get_qdrant)) -> Bm25Service:
    global _bm25_service
    if _bm25_service is None:
        _bm25_service = Bm25Service(_settings, qdrant)
    return _bm25_service


def get_corpus_indexer(
    settings: Settings = Depends(get_settings),
    embedding: EmbeddingService = Depends(get_embedding),
    qdrant: QdrantService = Depends(get_qdrant),
    bm25: Bm25Service = Depends(get_bm25),
) -> CorpusIndexerService:
    return CorpusIndexerService(settings, embedding, qdrant, bm25)
