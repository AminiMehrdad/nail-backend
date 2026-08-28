# Maia Nail API

A production-style REST API for a nail salon booking platform, built with NestJS, PostgreSQL, and Redis. It handles identity and role-based access, service catalog management, employee scheduling and availability, appointment booking with conflict-safe overlap protection, weighted-average-cost inventory management, and admin dashboards.

**Tech stack:** NestJS · TypeScript · PostgreSQL · Prisma ORM · Redis · JWT auth (access + refresh) · Docker Compose · Jest · Swagger/OpenAPI

## Highlights

- **Role-based booking engine** — customers, employees, and admins each see a different slice of the API; appointment status transitions are enforced per role, and finalized statuses can never be reopened.
- **Race-safe scheduling** — a database exclusion constraint prevents two overlapping active appointments for the same employee, returning `HTTP 409` on conflict instead of relying on application-level locking.
- **Inventory with real accounting rules** — materials use weighted-average costing, immutable audit-trail movements (protected by a DB trigger), automatic recipe-based deduction on appointment completion, and explicit reversal instead of silent edits.
- **Operational readiness** — `/health/live` and `/health/ready` endpoints, structured request logging, rate limiting, and a documented production checklist (secrets, CORS, cookies, backups, graceful shutdown).
- **Fully documented contract** — interactive Swagger UI, Joi-validated environment config, and an idempotent seed script for local onboarding.

## Local setup

```bash
cp .env.example .env
docker compose up -d
npm install
npx prisma migrate deploy
npm run seed
npm run start:dev
```

Swagger UI is at `http://localhost:3000/docs` and OpenAPI JSON at `/docs-json`. Seed is idempotent, refuses production, creates one account per role using `SEED_PASSWORD`, a service, employee schedule, and appointment. Never reuse seed credentials outside local development.

## API contract

- Auth: `POST /auth/register`, `/login`, `/refresh`, `/logout`, `/password-reset/request`, `/password-reset/confirm`; `GET /users/me`.
- Services: public `GET /services`; admin `GET/POST/PATCH /admin/services`; `GET/PATCH /admin/employees/:id/services`.
- Scheduling: `GET /availability/slots`; admin weekly availability CRUD at `/availability`; blocks at `/availability/blocks`.
- Appointments: authenticated `POST/GET /appointments`, `GET/PATCH /appointments/:id`, and `POST /appointments/:id/cancel`. Results and users use `{ items, meta: { page, limit, total, pages } }` pagination.
- Administration: `GET/POST/PATCH /users...`; `GET /dashboard/summary` is role-aware.
- Operations: `GET /health/live` is process liveness; `GET /health/ready` returns 503 unless PostgreSQL and Redis respond.
- Inventory: admin material, purchase, adjustment, immutable movement, count, recipe, profitability, and reporting endpoints are under `/admin/materials` and `/admin/inventory`. Assigned employees and admins use `/appointments/:id/material-usage`; customers cannot access inventory or costs.

Customers see only their appointments and can book/cancel future active appointments. Employees see only assigned appointments and may transition `PENDING → CONFIRMED/CANCELLED` and `CONFIRMED → COMPLETED/NO_SHOW/CANCELLED`. Admins manage all appointments; final statuses cannot be reopened. Database exclusion constraints prevent overlapping `PENDING` or `CONFIRMED` appointments for an employee and conflicts return HTTP 409.

Admin dashboard revenue is the sum of current service `priceMinor` for `COMPLETED` appointments. Service/user deactivation preserves appointment history.

## Materials and inventory

Quantities are PostgreSQL/Prisma `Decimal(18,6)` values and are serialized as decimal strings. Supported units are `PIECE`, `MILLILITER`, `LITER`, `GRAM`, and `KILOGRAM`. Recipe and movement quantities always use the material's catalog unit; the API performs no implicit unit conversion. Money and weighted-average unit costs are integer minor currency units.

Movement types are `OPENING_BALANCE`, `PURCHASE`, `APPOINTMENT_USAGE`, `MANUAL_USAGE`, `ADJUSTMENT_IN`, `ADJUSTMENT_OUT`, `WASTE`, `RETURN_IN`, `RETURN_OUT`, and `REVERSAL`. Movement rows are protected by a database trigger from update or deletion. Corrections create a linked `REVERSAL`; purchase/opening reversals also remove their cost contribution from the current weighted average when stock remains.

Purchases use weighted-average costing. For example, 10 ml at 100 minor units plus 10 ml purchased at 200 produces 20 ml at an average cost of 150. Each calculation rounds half-up to one integer minor unit. If pre-purchase stock is zero or negative, the new average is the purchase cost. Stock-changing requests lock the material row and commit its balance and ledger movement together.

Completing an appointment locks the appointment and deducts its current service recipe exactly once. Expected usage includes `wastePercent`; its unit cost is captured at completion and never repriced. Assigned employees or admins may record actual usage, which creates only the delta movement. Completed appointments and finalized counts cannot be edited. Inventory restoration is explicit through movement or appointment-usage reversal.

Negative stock is rejected with HTTP 409 by default. `INVENTORY_ALLOW_NEGATIVE_STOCK=true` is an explicit operational override. Admin inventory reports require a positive UTC range no longer than 366 days. Inventory value is current quantity × weighted-average cost; purchase, usage, and waste totals sum immutable movement costs; usage variance is actual minus expected quantity. `GET /admin/inventory/summary` returns valuation, low/out-of-stock counts, period costs, top materials, and recent movements.

## Production

Set unique strong JWT/reset secrets and exact comma-separated `CORS_ORIGINS`; terminate HTTPS at the reverse proxy and forward scheme/client IP correctly. Refresh cookies are HTTP-only, Secure in production, SameSite Strict, scoped to `/auth`, and require a same-site frontend. Inject a real `ResetDeliveryProvider` for SMS in production; the bundled provider is a no-op development stub and reset codes are returned only outside production.

Run `npx prisma migrate deploy` during release—never reset a populated database. Back up PostgreSQL with `pg_dump --format=custom` and restore into a tested empty database with `pg_restore`; back up Redis only if refresh-session continuity is required. Monitor `/health/ready`, HTTP 5xx/429 rates, database capacity, and Redis availability. Graceful shutdown closes Prisma and Redis connections.

## Verification

```bash
npm run lint
npm run build
npm test
npm run test:e2e
```

## License

MIT — see [LICENSE](./LICENSE).
