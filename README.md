# Dine-In QR Table-Ordering Backend

REST API for a dine-in QR table-ordering system designed for Indian restaurants (GST, FSSAI, DPDP Act 2023, WhatsApp Business Cloud API), architected as a modular NestJS monolith ready for multi-restaurant expansion.

## Tech Stack
- **Runtime / Framework:** Node.js + NestJS (TypeScript) under `/api/v1`
- **Database & Migrations:** PostgreSQL + Prisma Migrate
- **Cache / Queues / Rate Limiting:** Redis (`ioredis`)
- **Auth & Security:** Argon2id password hashing, short-lived JWT access tokens, rotating refresh tokens with family reuse detection, role-based access control (`owner`, `manager`, `waiter`, `kitchen`), Helmet, strict CORS, Zod env validation
- **Observability:** Pino structured HTTP logging (`nestjs-pino` with secret redaction), Sentry error hook, `/api/v1/health`
- **API Docs:** OpenAPI / Swagger UI at `/api/docs`

## Local Setup

1. Copy environment variables:
   ```bash
   cp .env.example .env
   ```
2. Start PostgreSQL, Redis, and the API via Docker Compose:
   ```bash
   docker-compose up --build
   ```
3. Or run locally with Node.js (requires PostgreSQL & Redis running):
   ```bash
   npm install
   npx prisma migrate deploy
   npm run start:dev
   ```

## Running Tests
```bash
npm test
npm run test:e2e
```

## Build Milestones
1. **Step 1 (Completed):** Project setup, Docker, config validation, Prisma schema & initial migration, Pino/Sentry/Helmet/Swagger, Health endpoint, Staff Auth (Argon2id, JWT access + rotating refresh tokens, RBAC guards).
2. **Step 2 (Completed):** Restaurant settings & DPDP/FSSAI public info (`GET /r/:slug/info`), Staff CRUD (`/staff`), Tables CRUD & QR PNG/PDF/printable sheet generation (`/tables`), Menu categories/items/variants/addons + IST timing filters + instant out-of-stock toggle (`/menu`, `GET /r/:slug/menu`), and abstracted Storage (`local` or `vercel_blob` via `BLOB_READ_WRITE_TOKEN`).
3. **Step 3 (Completed):** Table sessions (`pending | active | bill_requested | paid | closed`), QR scan session creation (`GET /r/:slug/t/:qrToken`), table move/merge/open/close, customer & staff ordering with `Idempotency-Key`, server-side pricing & snapshots, staff-only order transitions & KOT receipt (`GET /orders/:id/kot`), and SSE realtime streams + `Last-Event-ID` + polling fallback.
4. **Step 4 (Completed):** Billing & GST math (inclusive/exclusive, proportional pre-tax discount, GST on service charge, 50/50 CGST/SGST split, whole-rupee round-off), gap-free Indian FY sequential invoice numbering (`2026-27/0001` via DB row lock), itemised Tax Invoice PDF (`pdfkit`) + signed expiring download URLs, owner-only discounts, item voids, counter payments (`cash | upi | card`), and audit logs viewer (`GET /audit-logs`).
5. **Step 5 (Completed):** WhatsApp bill PDF delivery (`Mock` + `Meta Cloud API`, BullMQ retries, `wa.me` share link fallback, HMAC-verified delivery webhooks), verified reviews (with unconditional Google review link), owner/manager reports + CSV export, coupons CRUD, and DPDP Act 2023 phone deletion & retention job.
6. **Step 6 (Next):** Rate limiting (Redis), database backup/restore scripts & docs, seed script, full integration tests, hardening.
6. **Step 6:** Rate limiting, full integration tests, backup/restore docs, hardening.
