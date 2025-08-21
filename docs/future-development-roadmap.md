# Future Development Roadmap

This document contains all planned features, improvements, and implementation items that were identified during the production preparation phase. Items are organized by priority and development timeline.

*Last Updated: August 20, 2025*

---

## 🔁 Recent Refactor & Status (Aug 20, 2025)

- Completed a large-scale refactor of the WhatsApp area to improve separation of concerns:
  - Extracted SessionManager, MessageManager, MessageSender, ClientHandlers, RetryWorker, and a TemplateResolver.
  - Controllers (sessions, messages) were simplified and mapping/pagination logic moved to helper modules.
  - Mongoose models were split into per-model files and a DatabaseManager singleton was added.
  - Repositories were adjusted to avoid fragile ReturnType<Mongoose> typings during the refactor.
- Validation status:
  - Repeated TypeScript checks were executed inside the development container; no blocking TypeScript errors were reported in the latest runs (only a Node inspector runtime warning remained).
  - The full test suite has not been executed successfully in-container: `npm test` failed with `jest: command not found` in the runtime environment. Running the test suite requires installing devDependencies in the container (e.g. `docker-compose exec whatsapp-service npm ci`) and then running `npm test`.
- Immediate next steps (high priority):
  1. Run the full test suite inside the whatsapp-service container and fix any failing tests or runtime issues.
  2. Tighten Mongoose typings in repositories and services where `any`/loosened types were used as a pragmatic stopgap.
  3. Add unit tests for new modules (managers, handlers, template resolver) and integration tests for critical flows.
  4. Prepare a PR with a clear changelog and CI updates (install devDependencies in CI, run lint/type-check/tests).

> Notes: The refactor focused on keeping public APIs stable (WhatsAppService facade methods preserved) while improving internal maintainability. See source for new modules under `src/services/whatsapp/` and `src/controllers/helpers/`.

---

## 📌 Current Progress — Detailed (Aug 20, 2025)

This section provides a concise, actionable snapshot of what changed during the refactor, current validation state, and immediate tasks for engineering.

- Scope of refactor:
  - Moved WhatsApp concerns into `src/services/whatsapp/` (added: `client-manager.ts`, `client-handlers.ts`, `session-manager.ts`, `message-sender.ts`, `message-manager.ts`, `retry-worker.ts`, `template-resolver.ts`).
  - Controllers simplified; mapping/pagination helpers added under `src/controllers/helpers/`.
  - Models split into per-model modules and a `DatabaseManager` under `src/models/`.
  - Repository adjustments made to reduce fragile Mongoose ReturnType<> usages.

- Validation & CI status:
  - TypeScript checks were executed repeatedly in the development container; latest runs reported only a Node inspector runtime warning and no blocking type errors.
  - The test suite has not been run successfully inside the container: `jest` is missing in the runtime environment and `npm test` exits with `jest: command not found`.
  - `npm ci` has been executed in the container (devDependencies are available if the container environment installs them).

- Known gaps / technical debt introduced intentionally during refactor:
  - A small number of repository/service functions use pragmatic `any` or `Promise<any[]>` to avoid blocking on Mongoose typing mismatches. These should be tightened.
  - Some service files (e.g., `message-status.service.ts`) are placeholders and need completion.

- Recent fixes (Aug 20, 2025):
  - Tightened message repository return types to use `LeanMessage` for lean query results and ensured `.lean().exec()` is used for stable plain objects (`src/repositories/message.repository.ts`).
  - Updated message history mappers and history service to operate on `LeanMessage` and return `PrivateMessage` domain types (`src/services/messages/helpers/history-mapper.ts`, `src/services/messages/message-history.service.ts`).
  - Typed retry and retry-worker flows to use `LeanMessage` in retry logic (`src/services/messages/message-retry.service.ts`, `src/services/whatsapp/retry-worker.ts`).
  - Implemented `MessageStatusService` for status queries (`src/services/messages/message-status.service.ts`).
  - Ran TypeScript type-check in the development container after changes; the run reported only a Node inspector runtime warning and no blocking TypeScript errors.

- Immediate next actionable tasks (owner: engineering):
  1. Ensure devDependencies are installed in CI/dev container and run the full test suite; fix failing tests and route config issues noted in unit tests.
  2. Replace remaining pragmatic `any` usages in repositories and services with precise domain types; add unit tests for those paths.
  3. Add unit tests for new modules (SessionManager, MessageManager, ClientHandlers, TemplateResolver) and integration tests for message send/retry flows.
  4. Prepare PR with changelog, update CI to run: install devDependencies → lint → type-check → test, and include commands to install devDependencies in CI environment.

- Helpful references (quick links in repo):
  - WhatsApp services: `src/services/whatsapp/`
  - Controller helpers: `src/controllers/helpers/`
  - Repositories: `src/repositories/`
  - Models: `src/models/`

---

## 🛠️ WhatsApp Refactor — Technical Summary

This section documents the large-scale refactor performed to separate concerns in the WhatsApp area and provides guidance for reviewers and maintainers.

Purpose
- Improve maintainability by splitting responsibilities into small, focused modules.
- Make components testable in isolation (managers, sender, handlers, retry worker).
- Reduce file size and complexity in controllers and core services.

What changed (high-level)
- WhatsApp-specific logic moved to `src/services/whatsapp/` and split into:
  - `client-manager.ts` — life-cycle and initialization of whatsapp-web.js clients
  - `client-handlers.ts` — QR/auth/ready/disconnect event handling (emits webhook-style events)
  - `session-manager.ts` — session lifecycle (create, initialize client, logout, destroy)
  - `message-sender.ts` — preparing, persisting and sending messages (sensitivity redaction, template resolution)
  - `message-manager.ts` — higher-level message operations (history, retry delegator)
  - `retry-worker.ts` — background retry processing loop
  - `template-resolver.ts` — centralized template rendering and variable substitution
  - `index.ts` / `service.index.ts` — small factory / barrel files

- Controllers were simplified and mapping / pagination moved to `src/controllers/helpers/`.
- Models were split into per-model files under `src/models/` and a `DatabaseManager` singleton added for DB lifecycle.
- Repositories were updated to return lean plain objects (use `.lean().exec()`) and use `LeanMessage` types to improve type-safety.

Public surface preserved
- The `WhatsAppService` façade (`src/services/whatsapp.service.ts`) kept its public methods to minimize required changes by callers:
  - getInstance(), createSession(), initializeClientForSession(), sendMessage(), listSessions(), getSessionInfo(), logoutSession(), destroySession(), retryMessage(), shutdown()

Migration notes (runtime)
- The refactor does not change persisted data schema (Mongoose schemas unchanged), but moved logic that updates session status and QR codes into `ClientHandlers`.
- Ensure any deployment scripts or monitoring that referenced old internal paths are updated to use the new modules if needed.

Type & testing notes
- Repositories now return `LeanMessage` from lean queries; callers were updated to accept LeanMessage.
- A small set of functions temporarily used pragmatic types during early refactor; these were tightened in the recent changes but please review `src/repositories/` for remaining `any` uses.
- Run full type-check and unit tests in the development container after pulling these changes:
  1. docker-compose exec whatsapp-service npm ci
  2. docker-compose exec whatsapp-service npm run -s type-check
  3. docker-compose exec whatsapp-service npm test

Testing checklist for reviewers
- Unit tests for:
  - `MessageSender` (send happy path, send failure path)
  - `ClientHandlers` (QR, authenticated, ready, disconnected update DB/emit)
  - `SessionManager` (create/init/logout/destroy flows)
  - `TemplateResolver` (variable substitution, missing required vars)
  - `MessageRetryService` (block retry categories, retry flow)
- Integration tests for message send → db persisted → retry worker picks candidate
- Confirm controllers return unchanged API shapes (responses, HTTP status codes)

PR checklist before merge
- [ ] CI passes: lint → type-check → unit tests
- [ ] Add/adjust unit tests for new modules where missing
- [ ] Update README or developer setup notes if environment steps changed (e.g., installing devDependencies in containers)
- [ ] Add a short changelog entry describing the refactor and migration steps

Owners & contact
- Primary: Core Messaging Team
- Secondary: Backend Platform Team

---

## ✅ Status Update — Code Tightening Completed (Aug 20, 2025)

Short summary of code-only work that was completed as requested:

- Replaced remaining pragmatic `any` usages in `src/services/**` and `src/repositories/**` with domain types (`LeanMessage`, `SessionDoc`, `PrivateMessage`) where applicable.
- Updated callers to consume the tightened types and removed unsafe `.lean()`/`.exec()` casts where no longer necessary.
- Implemented `MessageStatusService` and tightened message/session repository return types to use lean document shapes.
- Updated `MessageManager`, `MessageHistoryService`, `MessageRetryService`, `RetryWorker`, and related mappers to use the domain lean types.
- Ran TypeScript `tsc --noEmit` in the development container; no blocking type errors were reported (container inspector runtime warning only).

Current focus (next immediate actions):
1. Install devDependencies in container/CI and run the full test suite (`jest`) to surface runtime/test failures.
2. Fix test route configuration issues and failing unit/integration tests.
3. Prepare PR with changelog, CI updates, and the testing matrix.

---

## 🔐 Authentication & Security Enhancements

### X-API-Key Implementation **[P0 - Critical]**
**Status:** 🟡 Documented but not implemented  
**Context:** Currently defined in OpenAPI spec and environment variables, but no middleware exists

**Original Location:** `docs/openapi.yaml` line 17, `.env.example` line 30  
**Current State:** 
- ✅ OpenAPI specification complete
- ✅ Environment configuration ready  
- ✅ Postman collection configured
- ❌ Authentication middleware missing
- ❌ Route protection not implemented

**Implementation Requirements:**
1. Create `src/middleware/auth.ts` with API key validation
2. Apply middleware to protected routes in `src/routes/`
3. Add error handling for invalid/missing keys
4. Update configuration to load `API_KEY` environment variable
5. Add authentication tests

**Notes:** All infrastructure is ready - only middleware implementation needed.

---

### JWT Token Authentication **[P1 - High Priority]**
**Status:** 🔵 Planned for future enhancement  
**Purpose:** Replace/supplement API key authentication with JWT tokens

**Implementation Plan:**
- User login/registration endpoints
- JWT token generation and validation
- Refresh token mechanism
- Role-based access control integration

---

### Role-Based Access Control (RBAC) **[P2 - Medium Priority]** 
**Status:** 🔵 Future enhancement  
**Purpose:** Fine-grained permissions for different user types

**Planned Roles:**
- `admin`: Full system access
- `operator`: Session and message management
- `viewer`: Read-only access to messages and sessions

---

## 🚀 Performance & Scalability

### Redis Caching Layer **[P1 - High Priority]**
**Status:** 🟡 Infrastructure prepared but removed from active config  
**Context:** Redis service was documented and archived in `docs/future-infrastructure.md`

**Original Location:** Previously in `docker-compose.yml`, now archived  
**Current State:**
- ✅ Docker configuration archived and documented
- ✅ Environment variables prepared (`REDIS_URL`)  
- ❌ Application integration not implemented
- ❌ Redis client dependencies not installed

**Implementation Requirements:**
1. Install Redis client: `npm install redis @types/redis`
2. Create `src/services/redis.service.ts`
3. Implement caching for:
   - WhatsApp session data and QR codes
   - Frequently accessed messages
   - Rate limiting counters
   - Message delivery status

**Re-integration Process:**
1. Restore Redis service config from documentation
2. Add Redis volume and dependency declarations
3. Implement application-level caching logic

---

### Load Balancing Logic **[P1 - High Priority]**
**Status:** 🟡 TODO identified in source code  
**Context:** Session selection currently uses first available session

**Original Location:** `src/services/whatsapp.service.ts` line 520  
**Current Implementation:** `return activeSessions[0].sessionId;`  
**TODO Comment:** "TODO: Implement load balancing logic here"

**Implementation Options:**
- Round-robin session selection
- Least-loaded session prioritization  
- Geographic proximity-based routing
- Session capacity-based distribution

---

### Database Query Optimization **[P2 - Medium Priority]**
**Status:** 🔵 Future enhancement
**Focus Areas:**
- Message history pagination improvements
- Session lookup optimization
- Aggregation pipeline enhancements
- Index optimization for high-volume queries

---

## 📊 Monitoring & Analytics

### Metrics Collection **[P1 - High Priority]**
**Status:** 🔵 Planned enhancement
**Scope:**
- Message delivery rates and timing
- Session connection success rates
- API response times and error rates
- Resource utilization monitoring

---

### Performance Dashboards **[P2 - Medium Priority]**
**Status:** 🔵 Future enhancement  
**Components:**
- Real-time message flow visualization
- Session health monitoring
- API performance metrics
- Error rate tracking and alerting

---

## 🔧 Feature Enhancements

### Message Templates System **[P1 - High Priority]**
**Status:** 🟡 Data structures defined but not fully implemented  
**Context:** Template schema exists in models but rendering not implemented

**Current State:**
- ✅ Database schema defined in `src/models/index.ts`
- ✅ TypeScript interfaces in `src/types/index.ts`
- ✅ DTO structures in `src/dto/index.ts`
- ❌ Template rendering engine not implemented
- ❌ Variable substitution logic missing
- ❌ Template management API endpoints not created

**Implementation Requirements:**
1. Create template rendering service
2. Implement variable substitution logic
3. Add template CRUD API endpoints
4. Add template validation and testing

---

### Message Scheduling **[P2 - Medium Priority]**
**Status:** 🔵 Future enhancement
**Features:**
- Schedule messages for future delivery
- Recurring message patterns
- Timezone-aware scheduling
- Bulk scheduling capabilities

---

### File/Media Message Support **[P3 - Low Priority]**
**Status:** 🔵 Future consideration
**Scope:**
- Image message sending
- Document attachment support
- Media validation and compression
- File storage integration

---

## 🧪 Testing & Quality Assurance

### Test Route Configuration Issues **[P0 - Critical]**
**Status:** 🟡 TODO items identified in test files  
**Context:** Test routes need configuration fixes

**Original Locations:**
- `src/tests/unit/message.controller.test.ts` lines 275, 296
- **TODO Comments:** "Fix route configuration for message status endpoint"

**Current Issue:** Message status endpoint tests are skipped due to route configuration problems

**Resolution Required:**
1. Fix route mounting in test setup
2. Ensure proper middleware chain for message status endpoint
3. Update test configuration to match production routes
4. Remove TODO comments and enable tests

---

### Performance Testing Framework **[P2 - Medium Priority]**
**Status:** 🔵 Future enhancement
**Components:**
- Load testing for concurrent message sending
- Session creation/destruction stress testing
- Database performance under load
- Memory leak detection

---

### Security Testing **[P2 - Medium Priority]**
**Status:** 🔵 Future enhancement
**Focus Areas:**
- API security vulnerability scanning
- Input validation exhaustive testing
- Authentication bypass attempt testing
- Rate limiting effectiveness validation

---

## 📱 API & Integration Improvements

### GraphQL API Layer **[P3 - Low Priority]**
**Status:** 🔵 Future consideration
**Benefits:**
- Flexible query capabilities
- Reduced over-fetching
- Real-time subscriptions for message status
- Better developer experience

---

### Webhook Retry Mechanisms **[P2 - Medium Priority]**
**Status:** 🔵 Future enhancement
**Features:**
- Exponential backoff retry logic
- Dead letter queue for failed webhooks
- Webhook endpoint health monitoring
- Delivery confirmation tracking

---

## 📝 Documentation & Developer Experience

### API Documentation Enhancement **[P1 - High Priority]**
**Status:** 🟡 OpenAPI spec contains future references  
**Context:** OpenAPI spec mentions "Future versions will include API key authentication"

**Current State:**
- ✅ Comprehensive OpenAPI 3.0.3 specification
- ✅ Postman collection with examples
- ❌ Documentation contains future implementation references

**Cleanup Required:**
1. Remove "Future versions will include" language from OpenAPI spec
2. Update documentation to reflect current capabilities only
3. Move planned features to this roadmap document

---

## Implementation Guidelines

### Priority Levels
- **P0**: Critical for next release (production blockers)
- **P1**: High priority for next quarter (major features)
- **P2**: Medium priority for next 6 months (enhancements)
- **P3**: Low priority for future consideration (nice-to-have)

### Implementation Process
1. **Planning Phase**
   - Create detailed technical specification
   - Design database schema changes if needed
   - Plan API endpoints and interfaces
   
2. **Development Phase**
   - Create feature branch from main
   - Implement with comprehensive unit tests
   - Add integration tests for API changes
   - Update TypeScript types and interfaces
   
3. **Documentation Phase**
   - Update OpenAPI specification
   - Update README and API documentation
   - Create/update Postman collection examples
   
4. **Review Phase**
   - Security review for auth/security features
   - Performance testing for scalability features
   - Code review and approval process
   
5. **Deployment Phase**
   - Gradual rollout with feature flags
   - Monitoring and alerting setup
   - Rollback plan preparation

### Development Standards
- **Testing**: Minimum 80% code coverage for new features
- **Documentation**: All public APIs must have OpenAPI documentation
- **Security**: Security review required for authentication/authorization changes
- **Performance**: Load testing required for scalability features
- **Backwards Compatibility**: Maintain API compatibility unless major version bump

### Notes
- All items were removed from active codebase during production preparation on July 21, 2025
- Original locations and context preserved in this document for easy reference
- Implementation details and technical specifications available in archived development notes
- Regular review of this roadmap recommended to adjust priorities based on business needs

---

*This roadmap serves as the single source of truth for all planned enhancements and ensures clean separation between current production functionality and future development plans.*
