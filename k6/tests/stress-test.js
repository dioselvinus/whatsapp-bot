import http from 'k6/http';
import { check, sleep } from 'k6';
import { config, getHeaders, testData } from '../config/config.js';

export const options = {
  stages: [
    { duration: '1m', target: 20 },
    { duration: '2m', target: 50 },
    { duration: '3m', target: config.stressVus },
    { duration: '2m', target: 50 },
    { duration: '1m', target: 0 },
  ],
  thresholds: {
    http_req_duration: [`p(95)<${config.stressMaxResponseTime}`],
    http_req_failed: [`rate<${config.stressErrorThreshold}`],
    checks: ['rate>0.75'],
  },
  tags: {
    test_type: 'stress_test_sessions',
    service: 'whatsapp-otp'
  }
};

const testSessions = testData.generateSessions(200);

export default function () {
  const sessionId = testSessions[Math.floor(Math.random() * testSessions.length)];

  // Health check under stress
  const healthResponse = http.get(`${config.baseUrl}/health`, { headers: getHeaders() });
  check(healthResponse, {
    'health check responds under stress': (r) => r.status === 200,
    'health check time acceptable under stress': (r) => r.timings.duration < 2000
  });

  sleep(0.2);

  // Multiple sessions list requests
  for (let i = 0; i < 3; i++) {
    const listResp = http.get(`${config.baseUrl}/api/v1/sessions`, { headers: getHeaders() });
    check(listResp, {
      [`sessions list ${i + 1} responds`]: (r) => r.status !== 0,
      [`sessions list ${i + 1} time OK`]: (r) => r.timings.duration < 3000
    });
    sleep(0.1);
  }

  // Create session
  const newSessionId = `stress-${__VU}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const createResp = http.post(`${config.baseUrl}/api/v1/sessions/create`, JSON.stringify({ sessionId: newSessionId, name: `Stress Session ${__VU}` }), { headers: getHeaders() });
  check(createResp, {
    'create session status acceptable': (r) => [200,201,400,401,409,500].includes(r.status),
    'create session time OK': (r) => r.timings.duration < 5000
  });

  sleep(0.5);

  // Check session status
  const statusResp = http.get(`${config.baseUrl}/api/v1/sessions/${newSessionId}/status`, { headers: getHeaders() });
  check(statusResp, {
    'session status responds': (r) => r.status !== 0,
    'session status time OK': (r) => r.timings.duration < 3000
  });

  sleep(0.5);

  // Delete session
  const delResp = http.del(`${config.baseUrl}/api/v1/sessions/${newSessionId}`, { headers: getHeaders() });
  check(delResp, {
    'delete session acceptable': (r) => [200,204,404,401,500].includes(r.status)
  });

  sleep(Math.random() * 1);
}
