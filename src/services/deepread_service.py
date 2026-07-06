import io
import json
import os
import sys
import tempfile
from contextlib import redirect_stdout
from pathlib import Path

from src.config import settings


def _setup_env() -> None:
    os.environ.setdefault("OPENAI_API_KEY", settings.llm_api_key)
    os.environ.setdefault("OPENAI_BASE_URL", settings.llm_api_url)
    os.environ.setdefault("OPENAI_MODEL", settings.llm_model)


async def generate_corpus(markdown: str, name: str = "doc") -> dict:
    _setup_env()
    from index.ingest import parse_document

    with tempfile.TemporaryDirectory() as tmpdir:
        md_path = os.path.join(tmpdir, f"{name}.md")
        with open(md_path, "w", encoding="utf-8") as f:
            f.write(markdown)
        buf = io.StringIO()
        with redirect_stdout(buf):
            corpus_path = parse_document(
                md_path, output=tmpdir, name=name, build_embedding_index=False
            )
        with open(corpus_path, encoding="utf-8") as f:
            corpus = json.load(f)
    return corpus


async def ask(
    corpus: dict,
    question: str,
    retrieval: str = "bm25",
    neighbor_window: str = "1,-1",
    max_rounds: int = 12,
) -> str:
    _setup_env()
    from agent.logger import JsonlLogger
    from agent.runner import run_agent
    from tool.corpus import load_corpus

    with tempfile.TemporaryDirectory() as tmpdir:
        corpus_path = os.path.join(tmpdir, "corpus.json")
        with open(corpus_path, "w", encoding="utf-8") as f:
            json.dump(corpus, f, ensure_ascii=False)

        nw = tuple(int(x) for x in neighbor_window.split(","))
        doc_index = load_corpus([corpus_path], neighbor_window=nw)

        disable_bm25 = retrieval not in ("bm25", "hybrid", "semantic")
        enable_vector = retrieval == "vector"
        enable_hybrid = retrieval == "hybrid"
        enable_semantic = retrieval == "semantic"

        logger = JsonlLogger(os.devnull)

        answer = run_agent(
            model=settings.llm_model,
            base_url=settings.llm_api_url,
            api_key=settings.llm_api_key,
            doc_index=doc_index,
            user_question=question,
            logger=logger,
            max_rounds=max_rounds,
            temperature=0.0,
            enable_multimodal=False,
            enable_vector=enable_vector,
            enable_hybrid=enable_hybrid,
            enable_semantic=enable_semantic,
            disable_bm25=disable_bm25,
            disable_regex=False,
            disable_read=False,
            embed_api_key=settings.embedding_api_key,
            embed_base_url=settings.embedding_api_url,
            embedding_model=settings.embedding_model,
            neighbor_window=nw,
            bm25_topk=5,
            regex_topk=3,
            vector_topk=5,
            hybrid_topk=5,
            rerank_api_key=settings.reranker_api_key,
            rerank_base_url=settings.reranker_api_url,
            rerank_model=settings.reranker_model,
            tool_fallback=True,
            enable_reasoning=True,
        )
    return answer
