# Documentation Index

## Overview
This directory contains the comprehensive documentation for the WhatsApp Private Messaging Service.

## Active Documentation

### Deployment
- **[Docker Deployment Guide](deployment/DOCKER_DEPLOYMENT_GUIDE.md)** - Complete guide for containerized deployment
- **[Deployment Checklist](DEPLOYMENT_CHECKLIST.md)** - Pre-deployment verification steps

### Testing & Coverage
- **[Testing Guide](TESTING.md)** - Comprehensive testing strategy and execution
- **[Coverage Report](COVERAGE_REPORT.md)** - Current test coverage analysis

### API Documentation
- **[OpenAPI Specification](openapi.yaml)** - REST API documentation

## Generated Documentation

### TypeDoc API Documentation
Generate comprehensive API documentation using TypeDoc:

```bash
npm run docs
npm run docs:serve
```

This will create detailed API documentation in the `docs/` directory and serve it locally on port 8080.

## Archive
Historical reports and documentation are maintained in timestamped archives:
- **[2025-07 Archive](archive/2025-07/)** - July 2025 historical documents

## Document Structure

```
docs/
├── README.md                    # This index
├── DEPLOYMENT_CHECKLIST.md     # Deployment verification
├── COVERAGE_REPORT.md           # Test coverage analysis
├── TESTING.md                   # Testing guide
├── openapi.yaml                 # API specification
├── deployment/                  # Deployment guides
│   └── DOCKER_DEPLOYMENT_GUIDE.md
├── archive/                     # Historical documents
│   └── 2025-07/                 # Timestamped archives
└── _next_phase/                 # Future development planning
```

## Maintenance

- **Living Documents**: Updated regularly to reflect current state
- **Historical Archive**: Completed reports preserved with timestamps
- **Generated Docs**: Automatically created from source code annotations

---

*Last updated: July 21, 2025*
*Documentation cleanup completed with 60% file reduction*
