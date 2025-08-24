import http from 'k6/http';
import { check, sleep } from 'k6';
import { config, getHeaders, testData } from '../config/config.js';

export const options = {
  stages: [
    { duration: '30s', target: 10 },
    { duration: '30s', target: 10 },
    { duration: config.spikeRampUp, target: config.spikeVus },
    { duration: config.spikeDuration, target: config.spikeVus },
    { duration: '30s', target: 10 },
    { duration: '30s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<3000'],
    http_req_failed: ['rate<0.1'],
    checks: ['rate>0.70'],
  },
  tags: {
    test_type: 'spike_test_sessions',
    service: 'whatsapp-otp'
  }
};

const testSessions = testData.generateSessions(300);

export default function () {
  const currentStage = getCurrentStage();
  const isSpike = currentStage === 'spike' || currentStage === 'maintain_spike';
  
  const sessionId = testSessions[Math.floor(Math.random() * testSessions.length)];

  // Health check during spike
  const healthResponse = http.get(`${config.baseUrl}/health`, { headers: getHeaders() });
  check(healthResponse, {
    'health responds during spike': (r) => r.status === 200,
    'health time acceptable during spike': (r) => r.timings.duration < (isSpike ? 5000 : 1000)
  });

  sleep(isSpike ? 0.1 : 1);

  // Sessions endpoint under spike
  const sessionsResponse = http.get(`${config.baseUrl}/api/v1/sessions`, { headers: getHeaders() });
  check(sessionsResponse, {
    'sessions API responds during spike': (r) => r.status !== 0,
    'sessions API time during spike': (r) => r.timings.duration < (isSpike ? 8000 : 2000),
    'sessions API status during spike': (r) => [200, 401, 500, 503, 504].includes(r.status)
  });

  sleep(isSpike ? 0.1 : 0.5);

  // Create session occasionally during spike
  if (Math.random() < 0.2) {
    const newSessionId = `spike-${__VU}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const createResponse = http.post(`${config.baseUrl}/api/v1/sessions/create`, JSON.stringify({ sessionId: newSessionId, name: `Spike Session ${__VU}` }), { headers: getHeaders(), timeout: isSpike ? '15s' : '5s' });

    check(createResponse, {
      'session create responds during spike': (r) => r.status !== 0,
      'session create time during spike': (r) => r.timings.duration < (isSpike ? 12000 : 4000),
      'session create status during spike': (r) => [200, 201, 400, 409, 429, 500, 503].includes(r.status)
    });

    sleep(isSpike ? 0.2 : 0.5);

    // Delete session to avoid buildup
    const deleteResponse = http.del(`${config.baseUrl}/api/v1/sessions/${newSessionId}`, { headers: getHeaders() });
    check(deleteResponse, {
      'session delete responds during spike': (r) => r.status !== 0,
      'session delete time during spike': (r) => r.timings.duration < (isSpike ? 8000 : 3000)
    });
  }

  sleep(Math.random() * (isSpike ? 0.2 : 1));
}

function getCurrentStage() {
  const elapsed = __ENV.K6_ELAPSED_TIME || 0;
  
  if (elapsed < 30) return 'normal_1';
  if (elapsed < 60) return 'normal_2';
  if (elapsed < 70) return 'spike';
  if (elapsed < 130) return 'maintain_spike';
  if (elapsed < 160) return 'back_to_normal';
  return 'cooldown';
}
