# ─── Build stage ─────────────────────────────────────────────────────────────
FROM node:20-alpine AS builder

RUN apk add --no-cache openssl libc6-compat

WORKDIR /app

# Install pnpm
RUN corepack enable && corepack prepare pnpm@latest --activate

# Copy dependency manifests and prisma schema
COPY package.json pnpm-lock.yaml .npmrc ./
COPY prisma ./prisma
RUN pnpm install --no-frozen-lockfile

# Copy source
COPY . .

# Generate Prisma client
RUN pnpm prisma generate --schema=./prisma/schema.prisma
RUN ls node_modules/.prisma || echo 'prisma not generated'

# Build NestJS app
RUN pnpm build

# ─── Production stage ─────────────────────────────────────────────────────────
FROM node:20-alpine AS production

RUN apk add --no-cache openssl libc6-compat

WORKDIR /app

ENV NODE_ENV=production

RUN corepack enable && corepack prepare pnpm@latest --activate

# Copy dependency manifests and prisma schema
COPY package.json pnpm-lock.yaml .npmrc ./
COPY prisma ./prisma

# Install all deps and generate Prisma client
RUN pnpm install --no-frozen-lockfile && npx prisma generate --schema=./prisma/schema.prisma

# Copy built output
COPY --from=builder /app/dist ./dist
COPY docs ./docs

EXPOSE 3000

CMD ["node", "dist/main"]
