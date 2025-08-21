# WhatsApp Private Messaging Service

Compact README — focused on developer onboarding and the conventions used in this repository.

Purpose
-------
A small, maintainable service for sending 1:1 private WhatsApp messages (OTP, notifications) with session management and message history.

Quick links
-----------
- Conventions: `docs/CONVENTIONS.md`
- API prefix: `/api/v1`
- Composed router: `src/routes/api.ts`

Prerequisites
-------------
- Node 18+
- MongoDB running locally or reachable via `MONGODB_URI`

Quick start
-----------
1. Install dependencies

   npm install

2. Create environment file

   cp .env.example .env
   # Edit `.env` with MONGODB_URI, WEBHOOK_SECRET, etc.

3. Run in development

   npm run dev

4. Run tests

   npm test

Project structure (short)
-------------------------
- src/app/         — app-level wiring (middleware, app router)
- src/routes/      — domain routes + `api.ts` (composed router)
- src/controllers/ — controllers + per-endpoint handlers
- src/services/    — business logic and integrations
- src/repositories/— DB access (lean types)
- src/models/      — Mongoose schemas
- src/dto/         — HTTP request/response DTOs
- src/types/       — internal/domain types
- src/utils/       — helpers (logger, validation)
- src/config/      — `getConfig()` and defaults

Routing and conventions
-----------------------
- Domain routers (messages, sessions) live in `src/routes/*.ts`.
- `src/routes/api.ts` composes domain routers and exposes `/health` and `/` info endpoints.
- Mount `api.ts` in the app (the app bootstraps the final router).
- DTOs are the external HTTP contract; internal `types` are domain shapes. Map domain -> DTO at handler boundary.

Configuration
-------------
Edit `.env` or override environment variables. Primary settings are port, mongo URI, and rate-limit config provided by `src/config/index.ts`.