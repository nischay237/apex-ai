import http from 'k6/http';
import crypto from 'k6/crypto';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '10s', target: 10 },
    { duration: '20s', target: 25 },
    { duration: '10s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<150'],
  },
};

const BASE = __ENV.APEX_AI_ENGINE_URL || 'http://localhost:8000';
const SECRET = __ENV.APEX_INTERNAL_SERVICE_SECRET || 'apex-local-ephemeral-dev-secret-do-not-use-in-prod';

export default function () {
  const health = http.get(`${BASE}/health`);
  check(health, { 'ai-engine health 200': (r) => r.status === 200 });

  const body = JSON.stringify({ files: { 'app.py': 'x = 1 + 2\n' } });
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = crypto.hmac('sha256', SECRET, `${ts}.${body}`, 'hex');

  const scan = http.post(`${BASE}/api/v1/security/scan`, body, {
    headers: {
      'Content-Type': 'application/json',
      'X-Apex-Timestamp': ts,
      'X-Apex-Signature': sig,
    },
  });
  check(scan, { 'security scan 200': (r) => r.status === 200 });
  sleep(0.1);
}
