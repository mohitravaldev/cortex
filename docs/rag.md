# RAG Pipeline — Cortex

This document explains the Retrieval-Augmented Generation (RAG) system used in Cortex to answer questions grounded in user-uploaded notes and POS records.

---

## Overview

```
User Query
    │
    ▼
┌───────────────────┐
│  Embed Query      │  → 1 536-dim vector via LLM provider
└────────┬──────────┘
         │
         ▼
┌───────────────────┐
│  pgvector Search  │  → cosine similarity, top_k = 8
└────────┬──────────┘
         │
         ▼
┌───────────────────┐
│  Build Context    │  → join retrieved chunk texts
└────────┬──────────┘
         │
         ▼
┌───────────────────┐
│  LLM Completion   │  → system prompt + context + user query
└────────┬──────────┘
         │
         ▼
{ answer, sources[] }
```

---

## 1. Chunking Strategy

Documents (Note body, POS raw text) are split into overlapping chunks before embedding.

| Parameter   | Value                        |
|-------------|------------------------------|
| Chunk size  | 500 words                    |
| Overlap     | 100 words                    |
| Step        | 400 words (500 − 100)        |

### Algorithm

1. Split the source text on whitespace (`text.split(/\s+/)`).
2. Slide a window of 500 words with a step of 400 words (i.e., 100-word overlap between consecutive chunks).
3. Each window is joined back into a string and stored as one chunk.
4. Each chunk is stored in the `Vector` table alongside its `chunkIndex` (0-based), `objectType`, and `objectId`.

### Idempotency

Before ingesting a document, any existing vectors with the same `(objectType, objectId)` are deleted. The ingestion job carries a job ID; BullMQ's unique job option prevents duplicate jobs from being enqueued for the same object.

---

## 2. Embedding Flow

```
Raw Chunk Text
      │
      ▼
ILlmProvider.embed(text)   ← OpenAiAdapter | GeminiAdapter
      │
      ▼
number[] (dim = EMBEDDING_DIM env, default 1536)
      │
      ▼
Stored in Vector.embedding  (Postgres type: vector(1536))
```

### Adapters

| Adapter       | Model                            | Env var        |
|---------------|----------------------------------|----------------|
| OpenAiAdapter | `text-embedding-3-small`         | `OPENAI_API_KEY` |
| GeminiAdapter | `embedding-001`                  | `GEMINI_API_KEY` |

Selected at runtime via `LLM_PROVIDER` env (`"openai"` or `"gemini"`).

---

## 3. Vector Storage

The vector search backend is selected at runtime via the `VECTOR_ADAPTER` env var.

| Value       | Adapter              | Status            |
|-------------|----------------------|-------------------|
| `pgvector`  | `PgVectorAdapter`    | Production-ready  |
| `redis`     | `RedisVectorAdapter` | Stub (returns []) |

### pgvector

The default adapter. The `Vector` table uses the Postgres `vector` type provided by the `pgvector` extension.

```sql
-- Similarity search used during RAG retrieval
SELECT id, "objectType", "objectId", "chunkIndex", text,
       1 - (embedding <=> query_vec::vector) AS score
FROM "Vector"
ORDER BY embedding <=> query_vec::vector
LIMIT 8;
```

- **Distance function**: cosine distance (`<=>`)
- **Index**: `ivfflat` index can be added for large datasets (not created by default — add via migration when vector count exceeds ~100 k).

---

## 4. RAG Pipeline (AiService)

### Step-by-step

1. **Embed query** — call `ILlmProvider.embed(userQuery)` → `queryVector: number[]`.
2. **Retrieve** — execute vector search via `IVectorAdapter.search(queryVector, 8)`, `top_k = 8`.
3. **Build context** — join retrieved chunk texts, separated by `\n\n---\n\n`.
4. **Compose prompt** — load system prompt template from `docs/prompt-template.txt`, inject `{context}` and `{question}` placeholders.
5. **LLM completion** — call `ILlmProvider.complete(fullPrompt)`, `temperature = 0.2`.
6. **Sanitize** — the answer is HTML-escaped before being returned to prevent XSS.
7. **Return** — `{ answer: string, sources: SourceDto[] }`.

### Source object

```ts
interface SourceDto {
  objectType:  string;   // "note" | "pos_record"
  objectId:    string;   // UUID of the parent document
  chunkIndex:  number;   // 0-based chunk offset within document
  score:       number;   // cosine similarity [0, 1]
}
```

---

## 5. Prompt Template

The system prompt lives in `backend/docs/prompt-template.txt` and is loaded once at module initialisation.

```
You are a helpful assistant for the Cortex application.
Answer the user's question using ONLY the context provided below.
If the answer is not present in the context, respond exactly:
"I don't know."
Do not make up information. Be concise and factual.

CONTEXT:
{context}

QUESTION:
{question}
```

The `{context}` placeholder is replaced with the joined chunk texts; `{question}` is replaced with the raw user query.

---

## 6. Ingestion Worker (BullMQ)

Queue name: **`ingestion`**

### Job payload

```ts
interface IngestionJob {
  objectType: 'note' | 'pos_record';
  objectId:   string;
  text:       string;
}
```

### Job steps

| Step | Description |
|------|-------------|
| 1. OCR  | Stub — passes `text` through unchanged (real OCR can be plugged in here). |
| 2. Chunk | Split text into overlapping chunks (500 tok / 100 overlap). |
| 3. Embed | Call `ILlmProvider.embed(chunk)` for each chunk. |
| 4. Upsert | Delete existing vectors for `(objectType, objectId)`, then bulk-insert new ones. |

Jobs are made unique by `{ objectType, objectId }` combination using BullMQ's `jobId` deduplication.

---

## 7. Rate Limiting

`POST /api/v1/ai/query` is protected by `@nestjs/throttler`:

| Env var          | Default | Description            |
|------------------|---------|------------------------|
| `RATE_LIMIT_TTL` | `60`    | Window duration (secs) |
| `RATE_LIMIT_MAX` | `20`    | Max requests / window  |

Exceeded requests receive `429 Too Many Requests`.
