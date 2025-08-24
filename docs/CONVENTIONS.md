# 📜 Codebase Conventions

This document outlines the architectural conventions used in this project. Following these guidelines ensures the codebase remains structured, navigable, and maintainable.

<p align="center">
  <img src="./assets/architecture.svg" alt="Architecture Diagram" width="700">
</p>

---

## 🏛️ High-Level Architecture

The project is organized into distinct layers, each with a clear responsibility.

- `src/app/`: **Application Wiring**
  - `middleware.ts`: Centralized middleware setup (CORS, Helmet, rate limiting, logging).
  - `routes.ts`: Mounts the main API router from `src/routes/api.ts`.

- `src/routes/`: **API Routes & Composition**
  - `messages.ts`, `sessions.ts`: Domain-specific route definitions.
  - `api.ts`: Composes all domain routers and exposes health check and info endpoints.

- `src/controllers/`: **Request/Response Handling**
  - Thin controllers that delegate to handlers.
  - `handlers/`: Contains the business logic for each endpoint, including validation, service calls, and response mapping.

- `src/services/`: **Business Logic**
  - `whatsapp/`: Manages the WhatsApp client, message sending, and retry logic.
  - `messages/`, `sessions/`: Domain-specific services for complex operations and queries.

- `src/repositories/`: **Database Access**
  - Handles all database queries and returns lean, unhydrated objects (`.lean()`).

- `src/models/`: **Mongoose Schemas**
  - Defines the structure of MongoDB documents.

- `src/dto/`: **Data Transfer Objects**
  - Defines the public API contract for HTTP requests and responses. These should be stable and client-friendly.

- `src/types/`: **Internal Domain Types**
  - Defines internal data structures, enums, and helper types used by services and repositories.

- `src/utils/`: **Shared Utilities**
  - Small, reusable helpers for logging, validation, and data transformation.

- `src/config/`: **Configuration Management**
  - `getConfig()` provides environment-aware configuration with sensible defaults.

- `src/index.ts`: **Application Bootstrap**
  - Initializes and starts the Express server.

---

## 🔑 Key Principles

- **Separation of Concerns**: Each layer has a single, well-defined responsibility.
- **DTO vs. Type**:
  - **DTOs** are for the public API. They use simple types like ISO date strings.
  - **Types** are for internal use. They can use complex types like `Date` objects and `ObjectId`.
  - **Mapping**: Always map from internal types to DTOs at the handler/controller boundary.
- **Centralized Middleware**: Configure all middleware in `src/app/middleware.ts` to ensure consistency.

---

## 🔐 Authentication

- The repository includes a basic API key middleware in `src/middleware/auth.ts`.
- To enable it, set the `API_KEY` environment variable. The middleware will then validate the `X-API-Key` header on protected routes.

---

## 🧪 Testing

- **Jest**: Used for both unit and integration tests.
- **Location**: Test files are located in `src/tests/`.
- **Execution**: Run tests with `npx jest`. Ensure `devDependencies` are installed.

---

## ✨ Examples

### Adding a New Route

1.  **Define the endpoint** in the appropriate file under `src/routes/`.
2.  **Create a controller method** and a corresponding handler in `src/controllers/handlers/`.
3.  **Implement the handler logic**:
    - Validate the incoming DTO.
    - Call the relevant service(s).
    - Map the result to a response DTO.
    - Send the response.

### Mapping a Database Object to a DTO

Use a dedicated mapper function to transform a lean database object into a client-friendly DTO.

```typescript
// Example from a handler
import { mapMessageToDto } from '../services/messages/helpers/history-mapper';

// ...
const message = await messageRepository.findById(id);
if (!message) {
  // ... handle not found
}
const messageDto = mapMessageToDto(message);
res.status(200).json(messageDto);
```
