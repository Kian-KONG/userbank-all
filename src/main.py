from fastapi import FastAPI

from src.routers import documents, corpus, embed, rerank, index, search

app = FastAPI(title="userbank-rag", version="1.0.0")

app.include_router(documents.router)
app.include_router(corpus.router)
app.include_router(embed.router)
app.include_router(rerank.router)
app.include_router(index.router)
app.include_router(search.router)


@app.get("/health")
async def health():
    return {"status": "ok", "version": "1.0.0"}
