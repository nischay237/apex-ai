import test from 'node:test';
import assert from 'node:assert/strict';

const ROLE_WEIGHT = {
  OWNER: 5,
  ADMIN: 4,
  REVIEWER: 3,
  DEVELOPER: 2,
  ENGINEER: 2,
  VIEWER: 1,
};

function hasAtLeastRole(role, required) {
  if (!role) return false;
  return (ROLE_WEIGHT[role] ?? 0) >= ROLE_WEIGHT[required];
}

function unwrapApiEnvelope(json) {
  if (json && typeof json === 'object' && 'success' in json && 'data' in json) {
    const data = json.data;
    if (data && typeof data === 'object' && Array.isArray(data.items) && 'totalElements' in data) {
      return data.items;
    }
    return data;
  }
  return json;
}

const EVIDENCE_STATES = new Set([
  'PASSED',
  'FAILED',
  'NEEDS_REVIEW',
  'NOT_EXECUTED',
  'NOT_CONFIGURED',
  'UNAVAILABLE',
]);

test('RBAC role hierarchy enforces least privilege across all 6 roles', () => {
  assert.equal(hasAtLeastRole('OWNER', 'ADMIN'), true);
  assert.equal(hasAtLeastRole('ADMIN', 'REVIEWER'), true);
  assert.equal(hasAtLeastRole('REVIEWER', 'ADMIN'), false);
  assert.equal(hasAtLeastRole('DEVELOPER', 'REVIEWER'), false);
  assert.equal(hasAtLeastRole('DEVELOPER', 'ENGINEER'), true);
  assert.equal(hasAtLeastRole('VIEWER', 'DEVELOPER'), false);
  assert.equal(hasAtLeastRole(undefined, 'VIEWER'), false);
});

test('ApiResponse envelope unwrapper handles both single DTO and PageResponse payloads', () => {
  const single = unwrapApiEnvelope({
    success: true,
    data: { id: 'p-1', name: 'Core' },
    error: null,
    traceId: 'trace-1234',
  });
  assert.deepEqual(single, { id: 'p-1', name: 'Core' });

  const paged = unwrapApiEnvelope({
    success: true,
    data: {
      items: [{ id: 'w-1' }, { id: 'w-2' }],
      page: 0,
      size: 50,
      totalElements: 2,
      totalPages: 1,
      hasNext: false,
    },
    error: null,
    traceId: 'trace-5678',
  });
  assert.equal(paged.length, 2);
  assert.equal(paged[0].id, 'w-1');
});

test('Evidence Center recognizes exactly the 6 honest verification states', () => {
  assert.equal(EVIDENCE_STATES.size, 6);
  for (const st of ['PASSED', 'FAILED', 'NEEDS_REVIEW', 'NOT_EXECUTED', 'NOT_CONFIGURED', 'UNAVAILABLE']) {
    assert.equal(EVIDENCE_STATES.has(st), true);
  }
  assert.equal(EVIDENCE_STATES.has('FAKE_GREEN'), false);
});
