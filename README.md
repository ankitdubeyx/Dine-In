# Dine-In QR Table-Ordering Backend

Production REST API (NestJS + TypeScript + PostgreSQL + Redis) for a dine-in QR table-ordering system designed for Indian restaurants (GST, FSSAI, DPDP Act 2023, WhatsApp Business Cloud API), architected as a single modular monolith ready for multi-restaurant expansion.

## Architecture Overview
- **API Prefix & Docs:** All REST endpoints live under `/api/v1`; auto-generated OpenAPI/Swagger UI at `/api/docs`.
- **Database:** PostgreSQL + Prisma Migrate (`prisma/schema.prisma`, `prisma/migrations/`). Monetary amounts are stored in integer **paise** (`price_paise`, `total_paise`) to eliminate floating-point drift.
- **Realtime (SSE):** `RealtimeService` streams staff/kitchen alerts (`alertSound: true`) and customer session updates with 20s heartbeats, `Last-Event-ID` replay buffer, and `/poll` fallback endpoints.
- **Queues & Rate Limiting:** Redis (`ioredis`) powers fixed-window Lua rate limiting (`RateLimitGuard`) and BullMQ retries for WhatsApp bill delivery.
- **Storage:** Abstracted behind `StorageProvider` (`local` static `/uploads/` for dev, `vercel_blob` via `BLOB_READ_WRITE_TOKEN` for production).
- **PDF & QR Generation:** Server-side PDF rendering via `pdfkit` (no Chromium dependency) and QR PNG/PDF/A4-sheet rendering via `qrcode`.
- **Security & Compliance:** Argon2id passwords, short-lived JWT access tokens + rotating refresh tokens with reuse family revocation, Helmet, strict CORS, Zod env validation, Pino log redaction, Sentry error hook, and DPDP Act 2023 consent/erasure/retention workflows.

## Module Structure
`auth`, `restaurants`, `staff`, `tables`, `menu`, `sessions`, `orders`, `bills`, `whatsapp`, `reviews`, `reports`, `coupons`, `realtime`, `audit`, `privacy`, `rate-limit`, `storage`, `health`, `prisma`, `redis`.

## Local Development (Docker Compose)
1. Copy env file and adjust secrets if needed:
   ```bash
   cp .env.example .env
   ```
2. Start PostgreSQL, Redis, and the API (automatically runs `prisma migrate deploy`):
   ```bash
   docker-compose up --build
   ```
3. Seed demo data (1 restaurant `mogal-mangalam`, 10 tables `T1`–`T10`, veg/non-veg/egg menu with variants & addons, and `owner`/`manager`/`waiter`/`kitchen` accounts):
   ```bash
   npx prisma db seed
   ```
4. Open Swagger docs at `http://localhost:3000/api/docs` and health check at `http://localhost:3000/api/v1/health`.

## Running Locally Without Docker
Requires PostgreSQL 16+ and Redis 7+:
```bash
npm install
cp .env.example .env
npx prisma generate
npx prisma migrate deploy
npx prisma db seed
npm run start:dev
```

## Running Tests
```bash
npm run build
npm test
npm run test:e2e
```
> Note: Unit and HTTP e2e suites run with mocked `PrismaService`/`RedisService` stubs and `BULLMQ_ENABLED=false` (configured in `test/setup-env.ts`), so they execute cleanly without requiring a live Postgres/Redis daemon.

## Database Backup & Restore Verification
Daily `pg_dump` backup (`RETENTION_DAYS=14` default):
```bash
DATABASE_URL="postgresql://user:pass@host:5432/dine_in_qr" ./scripts/backup-db.sh
```
Restore test procedure (restores into a temporary scratch database, verifies row counts across `restaurants`, `tables`, `orders`, `bills`, `payments`, and drops the scratch DB):
```bash
ADMIN_DATABASE_URL="postgresql://user:pass@host:5432/postgres" ./scripts/restore-test.sh ./backups/dine_in_qr_YYYYMMDDTHHMMSSZ.dump
```

## Deployment Notes (Mumbai Region — Render / Railway / Single VPS)
- Deploy PostgreSQL, Redis, and the Node API container (`Dockerfile`) in Mumbai (`ap-south-1` / Singapore fallback) for minimal latency.
- Set strong random 32+ char `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`.
- Set `CORS_ORIGINS` to your customer QR web domain and staff dashboard domain.
- Set `STORAGE_PROVIDER=vercel_blob` and `BLOB_READ_WRITE_TOKEN` for managed image uploads.
- Set `WHATSAPP_PROVIDER=meta` along with `WHATSAPP_META_ACCESS_TOKEN`, `WHATSAPP_META_PHONE_NUMBER_ID`, `WHATSAPP_META_APP_SECRET`, `WHATSAPP_META_WEBHOOK_VERIFY_TOKEN`, and `WHATSAPP_BILL_TEMPLATE_NAME` once your Meta utility template is approved.

## Build Milestones
1. **Step 1 (Completed):** Project setup, Docker, config validation, Prisma schema & initial migration, Pino/Sentry/Helmet/Swagger, Health endpoint, Staff Auth & RBAC.
2. **Step 2 (Completed):** Restaurant settings & DPDP/FSSAI public info, Staff CRUD, Tables CRUD & QR PNG/PDF/printable sheet generation, Menu & IST timing filters, Storage abstraction.
3. **Step 3 (Completed):** Table sessions, QR scan session entry, table move/merge, idempotent ordering with server-side pricing & snapshots, staff order handling & KOT, SSE realtime streams.
4. **Step 4 (Completed):** GST billing (inclusive/exclusive, proportional discount, service charge GST, CGST/SGST split, whole-rupee round-off), gap-free FY invoice numbering, PDF invoices, counter payments, audit logs viewer.
5. **Step 5 (Completed):** WhatsApp bill PDF delivery (`Mock` + `Meta Cloud API`, BullMQ retries, `wa.me` fallback, HMAC webhooks), verified reviews, reports + CSV export, coupons CRUD, DPDP deletion & retention job.
6. **Step 6 (Completed):** Redis Lua rate limiting (`RateLimitGuard`), Prisma demo seed script, daily backup & restore-test scripts, full end-to-end integration test, and production docs.
7. **Frontend (`web/`, Completed):** Next.js 15 App Router frontend styled with Saffron & Slate design tokens and wired to `/api/v1` + SSE realtime streams.

## Frontend (Next.js in `web/`)
```bash
cd web
cp .env.example .env.local
npm install
npm run dev
```
Runs on `http://localhost:3001` (already included in default `CORS_ORIGINS` in `.env.example` and `docker-compose.yml`). Configure `NEXT_PUBLIC_API_BASE_URL` (default `http://localhost:3000/api/v1`) and `NEXT_PUBLIC_DEFAULT_RESTAURANT_SLUG` (default `mogal-mangalam`).

### Key Routes
- **Customer:** `/customer/login` (guest table check-in) or `/r/:slug` (restaurant-specific table entry), `/r/:slug/t/:qrToken` (menu & customize), `/r/:slug/t/:qrToken/cart`, `/r/:slug/t/:qrToken/orders` (live SSE), `/r/:slug/t/:qrToken/bill` (GST breakdown, WhatsApp/PDF, review CTA), `/r/:slug/t/:qrToken/review`.
- **Admin & Staff:** `/admin` + `/admin/login` (owner/manager console), `/kitchen` + `/kitchen/login` (isolated kitchen KDS + dish stock without prices/admin info), `/staff/login` (general/waiter login), `/staff/orders` (admin kitchen & orders board with Open/Pause controls), `/staff/tables` (grid, open/close/move/merge, POS counter payment), `/admin/menu` (menu categories, items, inline price editing, variants & addons), `/admin/tables` (CRUD, QR PNG/PDF & printable A4 sheet), `/admin/reports` (sales metrics, top items, payment split, CSV export, reviews moderation).

### Frontend Verification
```bash
cd web
npm run typecheck
npm run build
```
