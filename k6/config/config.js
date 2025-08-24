// k6 Configuration for WhatsApp OTP Service
// Minimal config for sessions API testing only

const config = {
  // Base configuration
  baseUrl: __ENV.BASE_URL || 'http://localhost:3000',
  apiKey: __ENV.API_KEY || 'test-key',
  
  // Load test settings
  vus: parseInt(__ENV.VUS) || 10,
  duration: __ENV.DURATION || '2m',
  rampUp: __ENV.RAMP_UP || '30s',
  rampDown: __ENV.RAMP_DOWN || '30s',
  
  // Performance thresholds
  maxResponseTime: parseInt(__ENV.MAX_RESPONSE_TIME) || 1000,
  errorRateThreshold: parseFloat(__ENV.ERROR_RATE_THRESHOLD) || 0.01,
  minRps: parseFloat(__ENV.MIN_RPS) || 1,
  
  // Stress test settings
  stressVus: parseInt(__ENV.STRESS_VUS) || 50,
  stressMaxResponseTime: parseInt(__ENV.STRESS_MAX_RESPONSE_TIME) || 2000,
  stressErrorThreshold: parseFloat(__ENV.STRESS_ERROR_THRESHOLD) || 0.05,
  
  // Spike test settings
  spikeVus: parseInt(__ENV.SPIKE_VUS) || 100,
  spikeRampUp: __ENV.SPIKE_RAMP_UP || '10s',
  spikeDuration: __ENV.SPIKE_DURATION || '1m',
};

// Headers for API requests
export function getHeaders() {
  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${config.apiKey}`,
    'User-Agent': 'k6-load-test'
  };
}

// Test data generators
export const testData = {
  generateSessions: (count) => {
    const sessions = [];
    for (let i = 0; i < count; i++) {
      sessions.push(`session-${i}-${Date.now()}`);
    }
    return sessions;
  }
};

export { config };
