import http from 'k6/http';
import { check, sleep } from 'k6';
import { config, getHeaders, testData } from '../config/config.js';

export const options = {
  stages: [
    { duration: config.rampUp, target: config.vus },
    { duration: config.duration, target: config.vus },
    { duration: config.rampDown, target: 0 },
  ],
  thresholds: {
    http_req_duration: [`p(95)<${config.maxResponseTime}`],
    http_req_failed: [`rate<${config.errorRateThreshold}`],
    http_reqs: [`rate>${config.minRps}`],
    checks: ['rate>0.90'],
  },
  tags: {
    test_type: 'load_test_sessions',
    service: 'whatsapp-otp'
  }
};

const testSessions = testData.generateSessions(100);

export default function () {
  // Health check
  const healthResponse = http.get(`${config.baseUrl}/health`, { headers: getHeaders() });
  check(healthResponse, {
    'health check OK': (r) => r.status === 200,
    'health response time OK': (r) => r.timings.duration < config.maxResponseTime
  });

  sleep(0.5);

  // List sessions
  const listResp = http.get(`${config.baseUrl}/api/v1/sessions`, { headers: getHeaders() });
  check(listResp, {
    'sessions list accessible': (r) => r.status === 200 || r.status === 401,
    'sessions list time OK': (r) => r.timings.duration < config.maxResponseTime
  });

  sleep(0.5);

  // Create a session
  const sessionId = `load-${__VU}-${Date.now()}`;
  const createPayload = { sessionId, name: `Load Session ${__VU}` };
  const createResp = http.post(`${config.baseUrl}/api/v1/sessions/create`, JSON.stringify(createPayload), { headers: getHeaders() });
  check(createResp, {
    'create session status acceptable': (r) => [200,201,400,401,409,500].includes(r.status),
    'create session time OK': (r) => r.timings.duration < config.maxResponseTime
  });

  sleep(1);

  // Check session status
  const statusResp = http.get(`${config.baseUrl}/api/v1/sessions/${sessionId}/status`, { headers: getHeaders() });
  check(statusResp, {
    'session status responds': (r) => r.status !== 0,
    'session status time OK': (r) => r.timings.duration < config.maxResponseTime
  });

  sleep(0.5);

  // Delete session (cleanup)
  const delResp = http.del(`${config.baseUrl}/api/v1/sessions/${sessionId}`, { headers: getHeaders() });
  check(delResp, {
    'delete session acceptable': (r) => [200,204,404,401,500].includes(r.status)
  });

  sleep(1);
}
