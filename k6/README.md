# k6 Performance Testing for WhatsApp OTP Service

Minimal k6 setup for testing `/api/v1/sessions` endpoints only.

## Tests

- **load-test.js** - Regular load testing of sessions API
- **stress-test.js** - High-load stress testing of sessions API  
- **spike-test.js** - Sudden traffic spike testing of sessions API

## Quick Start

1. Copy environment template:
   ```bash
   cp .env.example .env
   ```

2. Edit `.env` to match your service configuration

3. Run all tests:
   ```bash
   ./scripts/run-tests.sh
   ```

4. Or run individual tests:
   ```bash
   k6 run tests/load-test.js
   k6 run tests/stress-test.js
   k6 run tests/spike-test.js
   ```

## Configuration

Environment variables (see `.env.example`):
- `BASE_URL` - Service endpoint (default: http://localhost:3000)
- `API_KEY` - Authentication key
- `VUS` - Virtual users for load test
- `DURATION` - Test duration
- Various thresholds and spike/stress parameters

## Requirements

- k6 installed locally or via Docker
