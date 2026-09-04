from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse

from src.core.config import settings
from src.core.dependencies import get_embedding, get_qdrant, get_reranker
from src.core.exceptions import AppError, app_error_handler, http_error_handler
from src.routers import embed, rerank, index, search, retrieve, vision, tables


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator:
    print(f"userbank-rag v1.0.0 starting (port {settings.port})")
    yield
    print("userbank-rag shutting down")


app = FastAPI(
    title="userbank-rag",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_exception_handler(AppError, app_error_handler)
app.add_exception_handler(HTTPException, http_error_handler)

app.include_router(embed.router, prefix="/api/v1")
app.include_router(rerank.router, prefix="/api/v1")
app.include_router(index.router, prefix="/api/v1")
app.include_router(search.router, prefix="/api/v1")
app.include_router(retrieve.router, prefix="/api/v1")
app.include_router(vision.router, prefix="/api/v1")
app.include_router(tables.router, prefix="/api/v1")


@app.get("/health")
async def health() -> JSONResponse:
    return JSONResponse({"status": "ok", "version": "1.0.0"})


@app.get("/health/ready")
async def health_ready() -> JSONResponse:
    checks: dict[str, str] = {"api": "ok"}
    try:
        get_qdrant(settings).ping()
        checks["qdrant"] = "ok"
    except Exception as exc:
        checks["qdrant"] = str(exc)

    try:
        await get_embedding(settings).probe()
        checks["embedding"] = "ok"
    except Exception as exc:
        checks["embedding"] = str(exc)

    try:
        await get_reranker(settings).probe()
        checks["reranker"] = "ok"
    except Exception as exc:
        checks["reranker"] = str(exc)

    degraded = any(value != "ok" for value in checks.values())
    status_code = 503 if degraded else 200
    return JSONResponse(
        status_code=status_code,
        content={
            "status": "degraded" if degraded else "ok",
            "version": "1.0.0",
            "checks": checks,
        },
    )


@app.get("/api/v1/health")
async def health_v1() -> JSONResponse:
    return await health()


@app.get("/api/v1/health/ready")
async def health_ready_v1() -> JSONResponse:
    return await health_ready()
