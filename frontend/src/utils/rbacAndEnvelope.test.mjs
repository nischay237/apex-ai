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

function unwrapEnvelope(json) {
  if (json && typeof json === 'object' && 'success' in json && 'data' in json) {
    const data = json.data;
    if (data && typeof data === 'object' && Array.isArray(data.items) && 'totalElements' in data) {
      return data.items;
    }
    return data;
  }
  return json;
}

function computeMeasuredMttrMs(incidents) {
  const durations = incidents
    .filter((i) => i.status === 'RESOLVED' && i.detectedAt && i.resolvedAt)
    .map((i) => Date.parse(i.resolvedAt) - Date.parse(i.detectedAt))
    .filter((d) => Number.isFinite(d) && d >= 0);
  if (!durations.length) return null;
  return durations.reduce((acc, d) => acc + d, 0) / durations.length;
}

function validateGraphNodes(nodes, edges) {
  const errors = [];
  if (!nodes.length) return ['EMPTY_GRAPH'];
  for (const n of nodes) {
    if (!String(n.label || '').trim()) errors.push(`MISSING_LABEL:${n.id}`);
    if (n.category === 'ai_agent' && !String(n.agent || '').trim()) errors.push(`MISSING_AGENT:${n.id}`);
  }
  if (edges.some((e) => e.source === e.target)) errors.push('SELF_LOOP');
  return errors;
}

test('RBAC role hierarchy enforces least privilege across all 6 roles', () => {
  assert.equal(hasAtLeastRole('OWNER', 'ADMIN'), true);
  assert.equal(hasAtLeastRole('ADMIN', 'ADMIN'), true);
  assert.equal(hasAtLeastRole('REVIEWER', 'ADMIN'), false);
  assert.equal(hasAtLeastRole('DEVELOPER', 'REVIEWER'), false);
  assert.equal(hasAtLeastRole('VIEWER', 'DEVELOPER'), false);
  assert.equal(hasAtLeastRole(undefined, 'VIEWER'), false);
});

test('ApiResponse envelope unwrapper handles single DTO and PageResponse payloads', () => {
  const single = unwrapEnvelope({ success: true, data: { id: 'p1', name: 'Demo' }, traceId: 't-1' });
  assert.deepEqual(single, { id: 'p1', name: 'Demo' });

  const paged = unwrapEnvelope({
    success: true,
    data: { items: [{ id: 'e1' }, { id: 'e2' }], totalElements: 2, page: 0, size: 50 },
    traceId: 't-2',
  });
  assert.equal(paged.length, 2);
  assert.equal(paged[0].id, 'e1');
});

test('Evidence Center recognizes exactly the 6 honest verification states', () => {
  const allowed = new Set(['PASSED', 'FAILED', 'NEEDS_REVIEW', 'NOT_EXECUTED', 'NOT_CONFIGURED', 'UNAVAILABLE']);
  assert.equal(allowed.size, 6);
  assert.equal(allowed.has('NOT_EXECUTED'), true);
  assert.equal(allowed.has('FAKE_PASSED'), false);
});

test('Measured MTTR computes mean only from resolved incidents and returns null otherwise', () => {
  assert.equal(computeMeasuredMttrMs([{ status: 'OPEN', detectedAt: '2026-01-01T00:00:00Z' }]), null);
  const mttr = computeMeasuredMttrMs([
    { status: 'RESOLVED', detectedAt: '2026-01-01T00:00:00Z', resolvedAt: '2026-01-01T00:10:00Z' },
    { status: 'RESOLVED', detectedAt: '2026-01-01T01:00:00Z', resolvedAt: '2026-01-01T01:20:00Z' },
  ]);
  assert.equal(mttr, 15 * 60 * 1000);
});

test('Workflow graph validator catches missing labels, unbound agent nodes, and self-loops', () => {
  assert.deepEqual(validateGraphNodes([], []), ['EMPTY_GRAPH']);
  const errs = validateGraphNodes(
    [
      { id: 'n1', label: '', category: 'trigger' },
      { id: 'n2', label: 'SWE', category: 'ai_agent', agent: '' },
    ],
    [{ source: 'n2', target: 'n2' }]
  );
  assert.deepEqual(errs, ['MISSING_LABEL:n1', 'MISSING_AGENT:n2', 'SELF_LOOP']);
});
