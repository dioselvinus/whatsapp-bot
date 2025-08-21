# Codebase Conventions

This document summarizes the conventions used in this project to keep the codebase structured, easy to navigate, and separated by concerns.

## High-level layout

- `src/app/` — Application-level wiring
  - `middleware.ts` — Centralized middleware (CORS, helmet, rate-limit from config, parsers, request logging)
  - `routes.ts` — Mounts the composed API router returned from `src/routes/api`

- `src/routes/` — Domain route modules and composition
  - `messages.ts` — Message-related route definitions
  - `sessions.ts` — Session-related route definitions
  - `api.ts` — Composed API router: mounts domain routers and exposes `/health`, `/` info endpoints

- `src/controllers/` — Thin controllers and per-endpoint handlers
  - Controllers forward to handlers and keep Express-specific glue minimal
  - `handlers/` contains per-endpoint business I/O (validation, mapping, calling services)

- `src/services/` — Business logic and external integrations
  - `whatsapp/` — Client manager, message sender, retry worker
  - `messages/`, `sessions/` — Domain services for queries/operations

- `src/repositories/` — Database access and queries; return lean DB shapes (use `.lean()`)
- `src/models/` — Mongoose schemas and model definitions
- `src/dto/` — Public API contracts (HTTP shapes, ISO-string dates, stable client surface)
- `src/types/` — Internal/domain types (Date objects, `_id` shapes, enums, local helper types)
- `src/utils/` — Small helpers: logger, request-logger, sensitivity, validation
- `src/config/` — `getConfig()` and environment defaults
- `src/index.ts` — App bootstrap (imports `src/app/*` to start server)

## Key Principles

- Separation of concerns: each layer has one responsibility (routes -> controllers -> handlers -> services -> repositories).
- DTO vs Type
  - DTOs are the public contract for HTTP requests/responses; keep these stable and simple (ISO date strings, client-friendly names).
  - Types are internal domain shapes (Date, ObjectId-like values) used by services and repositories.
  - Always map domain types -> DTOs at the handler/controller boundary using small, focused mappers.

- Middleware
  - Keep middleware configuration centralized in `src/app/middleware.ts` and read `getConfig()` for environment-specific values (rate-limit, CORS, etc.).

- Backwards compatibility
  - When refactoring, prefer introducing compatibility wrappers (re-exports) and deprecation notes before removing files.

## Examples

- Map a DB message to DTO in a handler:
  - Use `mapMessageToDto(leanMessage)` or similar helper in `src/services/messages/helpers/`.

- Add a new route
  1. Add endpoint to `src/routes/<domain>.ts`.
  2. Create a thin controller and a handler in `src/controllers/handlers/`.
  3. Handler should validate DTOs, call services, and return mapped DTOs.

## Clean-up process

- Keep compatibility re-exports for at least one release after renaming. Remove deprecated wrappers when consumers have migrated.

## Contact

- If you want additional conventions (testing, lint rules, PR checklist), add them here.
