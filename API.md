# RAG Backend API Documentation

Base URL: `http://localhost:3000`

All responses are JSON unless otherwise noted.

---

## 1. Health Check

### `GET /health`

Check the health status of all dependent services.

**Response 200** (all services healthy):

```json
{
  "status": "healthy",
  "checks": {
    "redis": "ok",
    "database": "ok",
    "vectorStore": "ok"
  }
}
```

**Response 503** (some services degraded):

```json
{
  "status": "degraded",
  "checks": {
    "redis": "ok",
    "database": "ok",
    "vectorStore": "error: connection refused"
  }
}
```

---

## 2. Document Upload

### `POST /documents/upload`

Upload a document for parsing and indexing. The file is processed asynchronously — use the returned `taskId` to poll for status.

**Request:**

- Content-Type: `multipart/form-data`
- Body: a file field (any field name)

```bash
curl -X POST http://localhost:3000/documents/upload \
  -F "file=@/path/to/document.pdf"
```

**Response 200:**

```json
{
  "taskId": "a1b2c3d4-...",
  "message": "Document queued for indexing"
}
```

**Response 400:**

```json
{
  "error": "No file uploaded"
}
```

---

## 3. Document Status

### `GET /documents/status/:taskId`

Check the indexing progress of a previously uploaded document.

**URL Parameters:**

| Parameter | Type   | Description              |
|-----------|--------|--------------------------|
| taskId    | string | The task ID from upload  |

**Response 200:**

```json
{
  "taskId": "a1b2c3d4-...",
  "status": "processing",
  "filename": "report.pdf",
  "chunksCount": null,
  "errorMessage": null,
  "createdAt": "2026-05-12T08:30:00.000Z"
}
```

`status` values:

| Status     | Description                                |
|------------|--------------------------------------------|
| pending    | Queued, waiting to be processed            |
| processing | Document is being parsed and indexed       |
| completed  | Successfully indexed, `chunksCount` filled |
| failed     | Processing failed, `errorMessage` filled   |

**Response 404:**

```json
{
  "error": "Task not found"
}
```

---

## 4. Chat (RAG Q&A)

### `POST /chat`

Ask a question about the indexed documents. Response is streamed via **Server-Sent Events (SSE)**.

**Request:**

- Content-Type: `application/json`

```json
{
  "question": "What is this document about?"
}
```

**Response 200** — SSE stream:

```
Content-Type: text/event-stream
```

Each message contains a text chunk:

```
data: {"chunk":"The document"}

data: {"chunk":" is about"}

data: {"chunk":" ..."}

data: [DONE]
```

On error:

```
event: error
data: {"error":"Something went wrong"}
```

**Response 400:**

```json
{
  "error": "question is required"
}
```

**Example (curl):**

```bash
curl -X POST http://localhost:3000/chat \
  -H "Content-Type: application/json" \
  -d '{"question": "Summarize the uploaded documents"}' \
  --no-buffer
```

**Example (JavaScript fetch with streaming):**

```js
const response = await fetch('http://localhost:3000/chat', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ question: 'What is this about?' }),
});

const reader = response.body
  .pipeThrough(new TextDecoderStream())
  .getReader();

while (true) {
  const { done, value } = await reader.read();
  if (done) break;

  for (const line of value.split('\n')) {
    if (line.startsWith('data: ') && line !== 'data: [DONE]') {
      const { chunk } = JSON.parse(line.slice(6));
      console.log(chunk); // append to UI
    }
  }
}
```

---

## Pipeline Overview

```
Upload → MinerU API (parse) → Recursive chunking (500 chars / 50 overlap)
       → Batch embedding → Qdrant vector store

Chat   → Embed question → Qdrant search (top-10)
       → Reranker (top-4) → LLM streaming via SSE
```
