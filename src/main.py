from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse

from src.core.config import settings
from src.core.exceptions import AppError, app_error_handler, http_error_handler
from src.core.dependencies import get_qdrant
from src.routers import documents, corpus, embed, rerank, index, search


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

app.include_router(documents.router, prefix="/api/v1")
app.include_router(corpus.router, prefix="/api/v1")
app.include_router(embed.router, prefix="/api/v1")
app.include_router(rerank.router, prefix="/api/v1")
app.include_router(index.router, prefix="/api/v1")
app.include_router(search.router, prefix="/api/v1")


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
        return JSONResponse(
            status_code=503,
            content={"status": "degraded", "version": "1.0.0", "checks": checks},
        )
    return JSONResponse({"status": "ok", "version": "1.0.0", "checks": checks})


@app.get("/api/v1/health")
async def health_v1() -> JSONResponse:
    return await health()


@app.get("/api/v1/health/ready")
async def health_ready_v1() -> JSONResponse:
    return await health_ready()
