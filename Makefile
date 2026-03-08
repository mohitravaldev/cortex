.PHONY: up down infra backend worker flutter seed test lint

# ─── Infrastructure ──────────────────────────────────────────────────────────
up:
	docker compose up -d

down:
	docker compose down

infra:
	docker compose up -d postgres redis minio

# ─── Backend ──────────────────────────────────────────────────────────────────
install:
	cd backend && pnpm install

migrate:
	cd backend && pnpm prisma migrate dev

seed:
	cd backend && pnpm prisma:seed

backend:
	cd backend && pnpm start:dev

worker:
	cd backend && pnpm start:worker

build:
	cd backend && pnpm build

test:
	cd backend && pnpm test

lint:
	cd backend && pnpm lint

# ─── Flutter ─────────────────────────────────────────────────────────────────
flutter-deps:
	cd mobile && flutter pub get

flutter-gen:
	cd mobile && dart run build_runner build --delete-conflicting-outputs

flutter-run:
	cd mobile && flutter run

flutter-test:
	cd mobile && flutter test

# ─── All ─────────────────────────────────────────────────────────────────────
setup: infra install migrate seed flutter-deps flutter-gen
	@echo "✅ Setup complete — run 'make backend' and 'make flutter-run' in separate terminals"
