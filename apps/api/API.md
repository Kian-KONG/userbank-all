# RAG Backend API Documentation

Base URL: `http://localhost:3000`

All responses are JSON unless otherwise noted. Chat endpoints return **Server-Sent Events (SSE)** streams.

---

## 1. Health Check

### `GET /health`

**Response 200:**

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

**Response 503** (degraded):

```json
{
  "status": "degraded",
  "checks": { "redis": "ok", "database": "ok", "vectorStore": "error: ..." }
}
```

---

## 2. Personas

### `GET /personas`

List all personas.

**Response 200:**

```json
[
  {
    "id": "uuid",
    "name": "Alexander Schmidt",
    "description": "B2C persona, Demanding Achiever from Munich, Germany.",
    "systemPrompt": "You are Alexander Schmidt...",
    "model": "deepseek-v4-pro",
    "temperature": 0.7,
    "traits": {
      "segment": "B2C",
      "location": "Munich, Germany",
      "category": "Demanding Achiever",
      "lastConversationTime": "15:08 Yesterday",
      "conversationCount": 8
    },
    "context": {
      "locale": "en"
    },
    "createdAt": "2026-05-12T...",
    "updatedAt": "2026-05-12T..."
  }
]
```

### `GET /personas/:id/seed-chat`

Get the seed interview transcript for chat-page default rendering.

- For the Alexander seed persona, this returns the curated real transcript.
- For other seed personas, this returns a generated transcript in a similar interview style.
- Non-seed personas return `400`.

**Response 200:**

```json
{
  "personaId": "org-id::seed-b2c-alexander-schmidt",
  "source": "real",
  "messages": [
    { "role": "user", "content": "What do you think about a theft-protection feature for your heat pump outdoor unit?" },
    { "role": "assistant", "content": "..." }
  ]
}
```

### `POST /personas`

Create a persona.

```json
{
  "name": "Dealer John",
  "systemPrompt": "You are Dealer John...",
  "model": "deepseek-v4-pro",
  "temperature": 0.7,
  "traits": {
    "segment": "B2B",
    "location": "Berlin, Germany",
    "category": "Regional dealer",
    "lastConversationTime": "10:50 3rd June",
    "conversationCount": 6
  }
}
```

Persona trait field definitions:

- `traits.segment`: `B2C` or `B2B`
- `traits.location`: display location string
- `traits.category`: persona category label
- `traits.lastConversationTime`: last conversation display time text
- `traits.conversationCount`: number of conversations
- `traits.detailProfile`: long-form persona detail text for detail/edit page display

Persona LLM grounding:

- `systemPrompt` is the final persona prompt injected to the model during chat.
- For seed personas, `systemPrompt` is generated from the detailed profile and kept in sync with the persona's decision style.

**Response 201** — returns created persona object.

### `PUT /personas/:id`

Update a persona (partial update — only send fields to change).

**Response 200** — returns updated persona.  
**Response 404** — persona not found.

### `DELETE /personas/:id`

**Response 204** — deleted.  
**Response 404** — not found.

---

## 3. Documents (Knowledge Base)

### `GET /documents`

List all uploaded documents.

**Response 200:**

```json
[
  {
    "id": "uuid",
    "filename": "report.pdf",
    "status": "completed",
    "chunksCount": 114,
    "storagePath": "path/in/minio",
    "errorMessage": null,
    "createdAt": "2026-05-12T..."
  }
]
```

### `POST /documents/upload`

Upload a document. Content-Type: `multipart/form-data`.

```bash
curl -X POST http://localhost:3000/documents/upload -F "file=@/path/to/document.pdf"
```

**Response 200:**

```json
{ "taskId": "uuid", "message": "Document queued for indexing" }
```

### `GET /documents/status/:taskId`

Check indexing progress of a document.

**Response 200:**

```json
{
  "taskId": "uuid",
  "status": "processing",
  "filename": "report.pdf",
  "chunksCount": null,
  "errorMessage": null,
  "createdAt": "2026-05-12T..."
}
```

Status values: `pending` → `processing` → `completed` | `failed`

**Response 404:** `{"error": "Task not found"}`

### `DELETE /documents/:id`

Delete a document and its chunk metadata and embeddings from PostgreSQL.

**Response 204** — deleted.  
**Response 404** — not found.

---

## 4. Chat (RAG Q&A)

### `POST /chat`

Multi-turn conversation with RAG context. Response is **SSE stream**.

**Request:**

```json
{
  "messages": [
    { "role": "user", "content": "What is flow duration curves?" },
    { "role": "assistant", "content": "Flow duration curves show..." },
    { "role": "user", "content": "Explain more." }
  ],
  "personaId": "uuid (optional)"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| messages | array | yes | Multi-turn conversation history |
| messages[].role | string | yes | `system`, `user`, or `assistant` |
| messages[].content | string | yes | Message text |
| personaId | string | no | Persona ID to inject system prompt |

The last `user` message is rewritten into a standalone retrieve query (`RAG_QUERY_REWRITE_ENABLED`, default on). Multi-query paraphrases stay off (`RAG_MULTI_QUERY_ENABLED=false`). Retrieve path: rewrite → optional multi-query merge → embed → cosine + BM25 → optional rerank → evidence gate → LLM. Rewrite failure falls back to the original question and still cannot bypass the evidence gate.

**SSE Response:**

```
event: meta
data: {"personaId":"...","citations":[{"id":"...","title":"...","snippet":"...","score":0.81,"evidence":"grounded"}],"evidence":"grounded"}

data: {"chunk":"Flow","personaId":"..."}

event: persona_done
data: {"personaId":"...","citations":[...],"evidence":"grounded","usage":{}}

event: result
data: {"conversationId":"..."}

data: [DONE]
```

`evidence` is a retrieval-system label, not model self-reported confidence:

| Value | Meaning |
|-------|---------|
| `grounded` | ≥2 passages with max quality score ≥ 0.5, or a survey table that has rows |
| `low_evidence` | 1 surviving passage, or ≥2 with max quality score < 0.5 |
| `abstain` | Empty retrieve, cosine floor dropped all dense hits, or retrieve failed. The model is instructed to say it does not know rather than invent document facts. Empty survey tables do not count as grounded. |

Rerank score threshold (`SEARCH_RERANK_SCORE_THRESHOLD`) defaults to `0.3`. Cosine floor is `SEARCH_SCORE_THRESHOLD` (default `0.3`) on `dense_score`. Quality score is rerank `score` when reranked, otherwise `dense_score` (RRF is ignored).

Error event:
```
event: error
data: {"error":"Something went wrong"}
```

**JavaScript fetch example:**

```js
const response = await fetch('http://localhost:3000/chat', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    messages: [{ role: 'user', content: 'Summarize the documents.' }],
    personaId: 'optional-persona-id',
  }),
});

const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
while (true) {
  const { done, value } = await reader.read();
  if (done) break;
  for (const line of value.split('\n')) {
    if (line.startsWith('data: ') && line !== 'data: [DONE]') {
      const { chunk } = JSON.parse(line.slice(6));
      // append chunk to UI
    }
  }
}
```

---

## 5. Product

### `POST /product/media/upload`

Upload product-related media (images, documents). Same as `/documents/upload` but contextualized for product analysis.

```bash
curl -X POST http://localhost:3000/product/media/upload -F "file=@/product-image.png"
```

**Response 200:** `{ "taskId": "uuid", "message": "Media queued for indexing" }`

### `POST /product/chat`

Product-specific chat with RAG context. SSE stream.

```json
{
  "messages": [{ "role": "user", "content": "Analyze this product." }],
  "personaId": "uuid (optional)",
  "productId": "uuid (optional)"
}
```

Works identically to `/chat` but uses a product-analysis system prompt template.

---

## Pipeline Overview

```
Upload → JS parse (unpdf / mammoth) → chunking (500 chars / 50 overlap)
      → batch embedding → PostgreSQL metadata + embeddings

    Chat   → embed question → cosine search + BM25
       → reranker (top-4) → LLM streaming via SSE
```
