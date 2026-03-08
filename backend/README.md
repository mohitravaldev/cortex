# Cortex Backend

NestJS REST API with Prisma ORM, pgvector RAG pipeline, BullMQ ingestion worker, and OpenAPI v3 docs.

## Prerequisites

- Node 20+
- pnpm 9+
- PostgreSQL 16 with pgvector extension (or run via Docker Compose)
- Redis 7+ (or run via Docker Compose)

## Setup

### 1. Install dependencies

```bash
pnpm install
```

### 2. Environment variables

```bash
cp ../.env.example .env
# Edit .env and fill in all required values
```

### 3. Database migrations

```bash
# Create/update the schema
pnpm prisma migrate dev --name init

# Generate Prisma client
pnpm prisma generate
```

### 4. Seed database

```bash
pnpm prisma:seed
# or: ts-node prisma/seed.ts
```

### 5. Start development server

```bash
pnpm start:dev
```

### 6. Start the ingestion worker (separate terminal)

```bash
pnpm start:worker
```

## API Documentation

Swagger UI: http://localhost:3000/api/docs
OpenAPI JSON: http://localhost:3000/api/docs-json

## Run Commands

| Command | Description |
|---------|-------------|
| `pnpm start:dev` | Dev server with hot reload |
| `pnpm start:prod` | Production server |
| `pnpm start:worker` | BullMQ ingestion worker |
| `pnpm build` | Compile TypeScript |
| `pnpm test` | Unit tests |
| `pnpm test:cov` | Tests with coverage |
| `pnpm lint` | ESLint |
| `pnpm format` | Prettier |

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_URL` | ✅ | PostgreSQL connection string (must include pgvector) |
| `REDIS_URL` | ✅ | Redis connection string |
| `MINIO_ENDPOINT` | ✅ | MinIO host |
| `MINIO_PORT` | ✅ | MinIO port |
| `MINIO_USE_SSL` | — | `true` / `false` (default: false) |
| `MINIO_ACCESS_KEY` | ✅ | MinIO access key |
| `MINIO_SECRET_KEY` | ✅ | MinIO secret key |
| `MINIO_BUCKET` | ✅ | MinIO bucket name |
| `LLM_PROVIDER` | ✅ | `openai` or `gemini` |
| `OPENAI_API_KEY` | ✅ (if openai) | OpenAI API key |
| `GEMINI_API_KEY` | ✅ (if gemini) | Google Gemini API key |
| `EMBEDDING_DIM` | — | Embedding dimensions (default: 1536) |
| `VECTOR_ADAPTER` | — | `pgvector` (default) |
| `JWT_SECRET` | ✅ | JWT signing secret |
| `JWT_REFRESH_SECRET` | ✅ | JWT refresh token secret |
| `JWT_EXPIRES_IN` | — | Access token TTL (default: 15m) |
| `JWT_REFRESH_EXPIRES_IN` | — | Refresh token TTL (default: 7d) |
| `RATE_LIMIT_TTL` | — | Rate limit window seconds (default: 60) |
| `RATE_LIMIT_MAX` | — | Max requests per window (default: 20) |
| `PORT` | — | Server port (default: 3000) |
| `NODE_ENV` | — | `development` / `production` |

## Module Overview

```
src/
├── auth/        POST /api/v1/auth/register|login|refresh
├── notes/       GET|POST /api/v1/notes, POST /api/v1/notes/sync
├── pos/         POST /api/v1/pos/import
├── ai/          POST /api/v1/ai/query  (RAG, rate-limited)
├── health/      GET  /api/v1/health
├── ingestion/   BullMQ worker (OCR stub → chunk → embed → upsert)
└── prisma/      PrismaService (shared DB client)
```

## Prisma Schema

```
User       → Note[], PosRecord[]
Note       → Vector[] (via noteId FK)
PosRecord  → Vector[] (via posRecordId FK)
Vector     → polymorphic (objectType + objectId + noteId|posRecordId)
```

Run `pnpm prisma studio` to open the Prisma data browser.
