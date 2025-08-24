# 🚀 Future Development Roadmap

This document outlines the planned features, improvements, and long-term vision for the WhatsApp Private Messaging Service.

*Last Updated: August 24, 2025*

---

## 🎯 Immediate Priorities (Q3 2025)

These items are the current focus and are critical for enhancing stability and security.

- **CI/CD Pipeline Hardening**
  - [ ] Ensure `devDependencies` are installed correctly in all CI stages.
  - [ ] Implement a full test suite run (lint, type-check, unit, integration) on every commit.
  - [ ] Add automated Docker image builds and pushes to a container registry.

- **Enhanced Typing & Test Coverage**
  - [ ] Eliminate remaining `any` types in favor of strict domain types.
  - [ ] Increase unit test coverage for `services`, `controllers`, and `repositories`.
  - [ ] Add integration tests for critical user flows (e.g., session creation, message sending).

- **Production-Ready Authentication**
  - [x] Implement robust API key or JWT-based authentication middleware.
  - [ ] Add role-based access control (RBAC) for different API endpoints.

---

## 🌟 Planned Features (Q4 2025 - Q1 2026)

These features will expand the service's capabilities and improve user experience.

- **Message Templates**
  - [ ] **P0**: Implement a system for creating, managing, and rendering message templates.
  - [ ] **P1**: Add support for dynamic placeholders and localization.

- **Redis Integration**
  - [ ] **P1**: Integrate Redis for optional caching of sessions and messages to improve performance.
  - [ ] **P2**: Use Redis for rate limiting and as a message queue for high-throughput scenarios.

- **Advanced Messaging**
  - [ ] **P2**: Implement message scheduling for future delivery.
  - [ ] **P2**: Add support for sending and receiving file/media attachments.

- **Webhook Reliability**
  - [ ] **P2**: Implement a webhook retry mechanism with exponential backoff.
  - [ ] **P3**: Add a dead-letter queue for failed webhook events to ensure no data is lost.

---

## 🏗️ Architectural Refinements

Long-term goals for improving the codebase and infrastructure.

- **Microservices Transition**
  - [ ] Explore splitting the service into smaller, more focused microservices (e.g., `session-manager`, `message-sender`).
- **GraphQL API**
  - [ ] Investigate adding a GraphQL endpoint alongside the REST API for more flexible data fetching.
- **Observability**
  - [ ] Integrate with a distributed tracing system (e.g., OpenTelemetry) for better monitoring and debugging.

---

## 📞 Contact

- **Primary Owner**: Phiraka R&D Team
- **Secondary Owner**: Dio Selvinus Silalebit

This roadmap is a living document and will be updated as priorities evolve.
