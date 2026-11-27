import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '15s', target: 15 },
    { duration: '30s', target: 50 },
    { duration: '15s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<250', 'p(99)<500'],
  },
};

const BASE = __ENV.APEX_BACKEND_URL || 'http://localhost:8080';

export default function () {
  const ready = http.get(`${BASE}/api/v1/health/ready`);
  check(ready, {
    'health ready is 200': (r) => r.status === 200,
    'has X-Trace-Id header': (r) => Boolean(r.headers['X-Trace-Id']),
  });

  const health = http.get(`${BASE}/api/v1/health`);
  check(health, {
    'health is 200': (r) => r.status === 200,
    'envelope success=true': (r) => r.json('success') === true,
  });

  sleep(0.2);
}
