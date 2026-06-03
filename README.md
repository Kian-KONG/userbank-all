# User Bank (userbank-web)

RAG-powered chat frontend for **User Bank** — a minimal React SPA that sends conversation queries
to `userbank-gateway` and renders answers with inline citation sources.

## Quick start

```bash
cp .env.example .env
npm install
npm run dev        # → http://localhost:5173
```

The dev server proxies `/api/*` to `http://localhost:8080` (see `vite.config.ts`).
Set `VITE_API_BASE_URL` in `.env` to point elsewhere.

## Directory structure

```
src/
  main.tsx                         # entry point
  App.tsx                          # router (default → /chat)
  index.css                        # global styles
  vite-env.d.ts                    # Vite env type declarations

  types/
    chat.ts                        # ChatRequest / ChatResponse / ChatMessage / Citation / Usage

  services/
    api-client.ts                  # fetch wrapper, POST /chat

  hooks/
    useChat.ts                     # chat state machine (messages, status, error)

  features/
    chat/
      components/
        ChatContainer.tsx          # orchestrator: messages list + input + loading/error
        ChatMessage.tsx            # single message bubble with citations
        ChatInput.tsx              # text input + send button
        CitationsList.tsx          # inline source list

  components/
    LoadingSpinner.tsx             # shared spinner
    ErrorMessage.tsx               # shared error banner

  pages/
    ChatPage.tsx                   # /chat route page
```

## API contract (userbank-gateway)

### `POST /chat`

| Field          | Type     | Note                    |
| -------------- | -------- | ----------------------- |
| messages       | array    | `{role, content}` pairs |
| collection_id  | string?  | optional doc scope      |
| stream         | boolean? | not used in v1          |

Response: `{ answer, citations[], usage }`

## Extending

- **File upload** — new `features/upload` folder, new route `/upload`
- **Doc management** — new `features/docs` folder with CRUD pages
- **Settings** — new `features/settings` folder, route `/settings`
- **Streaming** — update `useChat` to handle `ReadableStream` from the fetch response
