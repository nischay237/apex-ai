import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ExternalLink, Lock, Plus, RefreshCw, RotateCcw, Siren } from 'lucide-react';
import { api } from '@/api/client';
import { RbacGuard, hasAtLeastRole } from '@/components/RbacGuard';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';
import type {
  ApprovalRecord,
  DeadLetterItem,
  DeploymentRecord,
  HealthSnapshot,
  IncidentRecord,
  Project,
} from '@/types/apex';
import {
  Button,
  Card,
  ConfirmationDialog,
  DataTable,
  DateRangePicker,
  Drawer,
  EmptyState,
  ErrorState,
  FilterPanel,
  Input,
  LoadingSkeleton,
  MetricCard,
  Modal,
  PageHeader,
  Select,
  StatusBadge,
  Textarea,
  TraceTree,
  type ColumnDef,
  type TraceSpanNode,
} from '@/components/ui';
import {
  computeMeasuredMttrMs,
  formatCurrency,
  formatDurationMs,
  formatRelativeTime,
  isWithinDateRange,
  useDebouncedValue,
  type DateRangePreset,
} from '@/utils/formatters';

/* ── DEPLOYMENT CENTER ─────────────────────────────────────────────────── */
export function DeploymentsPage() {
  const qc = useQueryClient();
  const { pushToast } = useUiStore();
  const deployments = useQuery({
    queryKey: ['deployments'],
    queryFn: () => api.get<DeploymentRecord[]>('/api/v1/deployments'),
    refetchInterval: 8000,
  });
  const approvals = useQuery({
    queryKey: ['approvals'],
    queryFn: () => api.get<ApprovalRecord[]>('/api/v1/approvals'),
  });

  const [envFilter, setEnvFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search, 160);
  const [selected, setSelected] = useState<DeploymentRecord | null>(null);
  const [rollbackTarget, setRollbackTarget] = useState<DeploymentRecord | null>(null);

  const approvedRecovery = (approvals.data || []).find((a) => a.status === 'APPROVED') || null;

  const rollbackMutation = useMutation({
    mutationFn: (d: DeploymentRecord) =>
      api.post(`/api/v1/deployments/${d.id}/rollback`, {
        approvalId: approvedRecovery?.id,
        reason: 'Operator rollback triggered from Deployment Center',
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['deployments'] });
      setRollbackTarget(null);
      pushToast({ tone: 'success', title: 'Rollback deployment recorded' });
    },
    onError: (err) => {
      pushToast({ tone: 'error', title: 'Rollback blocked', description: err instanceof Error ? err.message : String(err) });
    },
  });

  const list = deployments.data || [];
  const filtered = useMemo(() => {
    const q = debounced.trim().toLowerCase();
    return list.filter((d) => {
      if (envFilter !== 'ALL' && d.environment.toUpperCase() !== envFilter) return false;
      return !q || d.imageTag.toLowerCase().includes(q) || (d.commitSha || '').toLowerCase().includes(q);
    });
  }, [list, envFilter, debounced]);

  const columns: ColumnDef<DeploymentRecord>[] = [
    {
      key: 'env',
      header: 'Environment',
      render: (d) => <StatusBadge status={d.environment} compact />,
    },
    {
      key: 'image',
      header: 'Version / Image Tag',
      render: (d) => (
        <div>
          <div className="font-mono text-[12px] font-medium text-[var(--text-primary)]">{d.imageTag}</div>
          <div className="text-[11px] font-mono text-[var(--text-muted)]">commit: {d.commitSha || '—'}</div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Health Status',
      sortable: true,
      sortValue: (d) => d.status,
      render: (d) => <StatusBadge status={d.status} compact />,
    },
    {
      key: 'by',
      header: 'Deployed By',
      render: (d) => <span className="font-mono text-[12px] text-[var(--text-secondary)]">{d.deployedBy || 'devops-agent'}</span>,
    },
    {
      key: 'time',
      header: 'Timestamp',
      sortable: true,
      sortValue: (d) => Date.parse(d.createdAt),
      render: (d) => <span className="text-[12px] text-[var(--text-muted)]">{formatRelativeTime(d.createdAt)}</span>,
    },
  ];

  if (deployments.isLoading) return <LoadingSkeleton rows={4} />;
  if (deployments.isError) return <ErrorState message={(deployments.error as Error).message} onRetry={() => void deployments.refetch()} />;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Deployments"
        subtitle="Approval-gated staging releases, environment health status, and RBAC-controlled rollbacks. Production always requires human authorization."
      />

      <div className="rounded-[10px] border border-[var(--semantic-warning-border)] bg-[var(--semantic-warning-soft)] px-4 py-2.5 flex items-center gap-2.5 text-[12px] text-[var(--text-primary)]">
        <Lock className="w-4 h-4 text-[var(--semantic-warning)] shrink-0" />
        <span>
          Production deployment guard active: AI agents cannot automatically promote unapproved builds to production.
        </span>
      </div>

      <FilterPanel search={search} onSearchChange={setSearch} searchPlaceholder="Search by image tag or commit SHA...">
        <Select value={envFilter} onChange={(e) => setEnvFilter(e.target.value)} className="w-40">
          <option value="ALL">All Environments</option>
          <option value="STAGING">Staging</option>
          <option value="PRODUCTION">Production</option>
        </Select>
      </FilterPanel>

      <DataTable
        data={filtered}
        columns={columns}
        rowKey={(d) => d.id}
        onRowClick={(d) => setSelected(d)}
        empty={
          <EmptyState
            title="No deployments recorded"
            description="Staging builds authorized through the Approval Center will appear here with health check status and rollback history."
          />
        }
      />

      <Drawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.imageTag || ''}
        subtitle={selected ? `${selected.environment} · deployed by ${selected.deployedBy || 'devops-agent'}` : ''}
      >
        {selected && (
          <div className="space-y-4 text-[12.5px]">
            <div className="flex items-center justify-between">
              <StatusBadge status={selected.status} />
              {selected.prUrl && (
                <a href={selected.prUrl} target="_blank" rel="noreferrer" className="text-[var(--accent-primary)] inline-flex items-center gap-1 hover:underline">
                  PR #{selected.prNumber} <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
            <dl className="space-y-2">
              {[
                ['Deployment ID', selected.id],
                ['Commit SHA', selected.commitSha || '—'],
                ['Approval ID', selected.approvalId || 'None linked'],
                ['Health Check URL', selected.healthCheckUrl || '—'],
                ['Created', new Date(selected.createdAt).toLocaleString()],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-2 py-1.5 border-b border-[var(--border-secondary)]">
                  <dt className="text-[var(--text-muted)]">{k}</dt>
                  <dd className="font-mono text-[var(--text-primary)] truncate">{v}</dd>
                </div>
              ))}
            </dl>
            <RbacGuard
              minRole="ADMIN"
              fallback={
                <div className="text-[12px] text-[var(--text-muted)]">
                  Rollback requires ADMIN role and an approved recovery authorization.
                </div>
              }
            >
              <Button
                variant="danger"
                size="sm"
                disabled={!approvedRecovery}
                onClick={() => setRollbackTarget(selected)}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {approvedRecovery ? 'Execute Authorized Rollback' : 'Requires Approved Recovery Gate'}
              </Button>
            </RbacGuard>
          </div>
        )}
      </Drawer>

      <ConfirmationDialog
        open={Boolean(rollbackTarget)}
        onClose={() => setRollbackTarget(null)}
        onConfirm={() => rollbackTarget && rollbackMutation.mutate(rollbackTarget)}
        title={`Rollback ${rollbackTarget?.imageTag || ''}?`}
        description="Marks the selected release as ROLLED_BACK and creates an audited rollback deployment record."
        confirmLabel="Confirm Rollback"
        loading={rollbackMutation.isPending}
      />
    </div>
  );
}

/* ── INCIDENT MANAGEMENT ───────────────────────────────────────────────── */
export function IncidentsPage() {
  const qc = useQueryClient();
  const { pushToast } = useUiStore();
  const projects = useQuery({ queryKey: ['projects'], queryFn: () => api.get<Project[]>('/api/v1/projects') });
  const incidents = useQuery({
    queryKey: ['incidents'],
    queryFn: () => api.get<IncidentRecord[]>('/api/v1/incidents'),
    refetchInterval: 8000,
  });

  const [reportOpen, setReportOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [severity, setSeverity] = useState('SEV2');
  const [description, setDescription] = useState('');
  const [selected, setSelected] = useState<IncidentRecord | null>(null);
  const [resolveTarget, setResolveTarget] = useState<IncidentRecord | null>(null);

  const createInc = useMutation({
    mutationFn: () =>
      api.post<IncidentRecord>('/api/v1/incidents', {
        projectId: projects.data?.[0]?.id,
        severity,
        title: title.trim(),
        description: description.trim() || undefined,
      }),
    onSuccess: (created) => {
      void qc.invalidateQueries({ queryKey: ['incidents'] });
      setReportOpen(false);
      setTitle('');
      setDescription('');
      setSelected(created);
      pushToast({ tone: 'warning', title: `${created.severity} incident logged` });
    },
  });

  const investigate = useMutation({
    mutationFn: (id: string) => api.post<IncidentRecord>(`/api/v1/incidents/${id}/investigate`),
    onSuccess: (updated) => {
      void qc.invalidateQueries({ queryKey: ['incidents'] });
      setSelected(updated);
      pushToast({ tone: 'info', title: 'SRE investigation dispatched' });
    },
  });

  const resolve = useMutation({
    mutationFn: (id: string) => api.post<IncidentRecord>(`/api/v1/incidents/${id}/resolve`),
    onSuccess: (updated) => {
      void qc.invalidateQueries({ queryKey: ['incidents'] });
      setSelected(updated);
      setResolveTarget(null);
      pushToast({ tone: 'success', title: 'Incident marked resolved' });
    },
  });

  const list = incidents.data || [];
  const openCount = list.filter((i) => i.status !== 'RESOLVED').length;
  const sev1Count = list.filter((i) => i.severity === 'SEV1' && i.status !== 'RESOLVED').length;
  const resolvedCount = list.filter((i) => i.status === 'RESOLVED').length;
  const mttrMs = computeMeasuredMttrMs(list);

  const columns: ColumnDef<IncidentRecord>[] = [
    { key: 'sev', header: 'Severity', render: (i) => <StatusBadge status={i.severity} compact /> },
    {
      key: 'title',
      header: 'Incident',
      render: (i) => (
        <div>
          <div className="font-medium text-[var(--text-primary)]">{i.title}</div>
          <div className="text-[11px] font-mono text-[var(--text-muted)]">
            commit: {i.correlatedCommitSha || 'uncorrelated'}
          </div>
        </div>
      ),
    },
    { key: 'status', header: 'Status', render: (i) => <StatusBadge status={i.status} compact /> },
    {
      key: 'detected',
      header: 'Detected',
      sortable: true,
      sortValue: (i) => Date.parse(i.detectedAt),
      render: (i) => <span className="text-[12px] text-[var(--text-muted)]">{formatRelativeTime(i.detectedAt)}</span>,
    },
  ];

  if (incidents.isLoading) return <LoadingSkeleton rows={4} />;
  if (incidents.isError) return <ErrorState message={(incidents.error as Error).message} onRetry={() => void incidents.refetch()} />;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Incidents"
        subtitle="SRE incident investigation separating confirmed telemetry evidence from AI-generated root-cause hypotheses."
        action={
          <Button onClick={() => setReportOpen(true)} disabled={!projects.data?.length}>
            <Plus className="w-3.5 h-3.5" /> Report Incident
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <MetricCard label="Open Incidents" value={openCount} tone={openCount > 0 ? 'warning' : 'neutral'} />
        <MetricCard label="Critical (SEV1)" value={sev1Count} tone={sev1Count > 0 ? 'error' : 'neutral'} />
        <MetricCard label="Resolved Incidents" value={resolvedCount} tone="success" />
        <MetricCard
          label="Measured MTTR"
          value={mttrMs != null ? formatDurationMs(mttrMs) : '—'}
          sublabel={mttrMs != null ? 'From resolved timestamps' : 'No resolved incidents yet'}
        />
      </div>

      <DataTable
        data={list}
        columns={columns}
        rowKey={(i) => i.id}
        onRowClick={(i) => setSelected(i)}
        empty={
          <EmptyState
            title="No operational incidents reported"
            description="Service health anomalies or manual SRE incident reports will appear here with runbook correlation."
          />
        }
      />

      <Drawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.title || ''}
        subtitle={selected ? `${selected.severity} · ${selected.status}` : ''}
      >
        {selected && (
          <div className="space-y-4 text-[12.5px]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <StatusBadge status={selected.severity} />
                <StatusBadge status={selected.status} />
              </div>
              {selected.status !== 'RESOLVED' && (
                <div className="flex items-center gap-2">
                  <Button size="xs" variant="secondary" onClick={() => investigate.mutate(selected.id)} disabled={investigate.isPending}>
                    <Siren className="w-3 h-3" /> Run SRE Investigation
                  </Button>
                  <Button size="xs" variant="success" onClick={() => setResolveTarget(selected)}>
                    <CheckCircle2 className="w-3 h-3" /> Resolve
                  </Button>
                </div>
              )}
            </div>

            {/* Explicitly separated Confirmed Evidence vs AI Hypothesis */}
            <div className="rounded-[9px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] p-3.5 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--semantic-info)]">
                Confirmed Evidence
              </div>
              <div className="space-y-1 text-[12px] font-mono text-[var(--text-secondary)]">
                <div>Detected: {new Date(selected.detectedAt).toLocaleString()}</div>
                <div>Correlated Commit: {selected.correlatedCommitSha || 'None confirmed'}</div>
                <div>Deployment ID: {selected.deploymentId || 'None linked'}</div>
              </div>
              {selected.description && <p className="text-[var(--text-primary)]">{selected.description}</p>}
            </div>

            <div className="rounded-[9px] border border-[var(--semantic-warning-border)] bg-[var(--semantic-warning-soft)] p-3.5 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--semantic-warning)]">
                AI Investigation Hypothesis (Requires Operator Verification)
              </div>
              <p className="text-[var(--text-primary)]">
                {selected.rootCauseHypothesis || 'No AI hypothesis generated yet. Trigger SRE Investigation to correlate logs and RAG runbooks.'}
              </p>
              {selected.matchedRunbookRefsJson && (
                <div className="text-[11.5px] font-mono text-[var(--text-secondary)]">
                  Matched Runbooks: {selected.matchedRunbookRefsJson}
                </div>
              )}
            </div>
          </div>
        )}
      </Drawer>

      <Modal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        title="Report Operational Incident"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setReportOpen(false)}>Cancel</Button>
            <Button size="sm" onClick={() => createInc.mutate()} disabled={!title.trim() || createInc.isPending}>
              Submit Incident
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="block text-[12px] text-[var(--text-secondary)] mb-1">Title</label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Elevated HikariCP connection wait latency" />
          </div>
          <div>
            <label className="block text-[12px] text-[var(--text-secondary)] mb-1">Severity</label>
            <Select value={severity} onChange={(e) => setSeverity(e.target.value)}>
              <option value="SEV1">SEV1 (Critical)</option>
              <option value="SEV2">SEV2 (High)</option>
              <option value="SEV3">SEV3 (Medium)</option>
            </Select>
          </div>
          <div>
            <label className="block text-[12px] text-[var(--text-secondary)] mb-1">Observed Evidence</label>
            <Textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
        </div>
      </Modal>

      <ConfirmationDialog
        open={Boolean(resolveTarget)}
        onClose={() => setResolveTarget(null)}
        onConfirm={() => resolveTarget && resolve.mutate(resolveTarget.id)}
        title="Resolve incident?"
        description="Marks the incident RESOLVED, records resolution timestamp for MTTR tracking, and writes an audit log."
        tone="success"
        confirmLabel="Mark Resolved"
        loading={resolve.isPending}
      />
    </div>
  );
}

/* ── OBSERVABILITY & SYSTEM HEALTH ─────────────────────────────────────── */
export function ObservabilityPage() {
  const user = useAuthStore((s) => s.user);
  const isAdmin = hasAtLeastRole(user?.role, 'ADMIN');
  const qc = useQueryClient();
  const { pushToast } = useUiStore();

  const health = useQuery({
    queryKey: ['system-health'],
    queryFn: () => api.get<HealthSnapshot>('/api/v1/health'),
    refetchInterval: 10000,
  });
  const dlq = useQuery({
    queryKey: ['operations-dlq'],
    queryFn: () => api.get<DeadLetterItem[]>('/api/v1/operations/dlq'),
    enabled: isAdmin,
    refetchInterval: 15000,
  });

  const [replayTarget, setReplayTarget] = useState<DeadLetterItem | null>(null);
  const replayMutation = useMutation({
    mutationFn: (id: string) => api.post(`/api/v1/operations/dlq/${id}/replay`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['operations-dlq'] });
      setReplayTarget(null);
      pushToast({ tone: 'success', title: 'Dead-letter event re-queued onto Transactional Outbox' });
    },
  });

  if (health.isLoading) return <LoadingSkeleton rows={3} />;
  if (health.isError) return <ErrorState message={(health.error as Error).message} onRetry={() => void health.refetch()} />;
  const h = health.data!;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Observability & System Health"
        subtitle="Live Control Plane readiness, Resilience4j CircuitBreaker & Bulkhead state, and Transactional Outbox Dead-Letter Queue."
        action={
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              void health.refetch();
              if (isAdmin) void dlq.refetch();
            }}
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <MetricCard label="Primary Database" value={h.database} tone={h.database === 'UP' ? 'success' : 'error'} />
        <MetricCard
          label="AI Execution Plane"
          value={h.aiEngineReachable ? 'CONNECTED' : 'UNREACHABLE'}
          tone={h.aiEngineReachable ? 'success' : 'warning'}
        />
        <MetricCard
          label="Circuit Breaker"
          value={h.resilience?.circuitBreakerState || 'CLOSED'}
          sublabel={`${h.resilience?.failedCalls ?? 0} failed / ${h.resilience?.bufferedCalls ?? 0} buffered`}
          tone={h.resilience?.circuitBreakerState === 'OPEN' ? 'error' : 'success'}
        />
        <MetricCard
          label="Bulkhead Capacity"
          value={`${h.resilience?.bulkheadAvailableCalls ?? '-'} / ${h.resilience?.bulkheadMaxConcurrentCalls ?? '-'}`}
          sublabel="Available concurrent slots"
          tone="info"
        />
      </div>

      <RbacGuard
        minRole="ADMIN"
        fallback={
          <Card className="text-[12.5px] text-[var(--text-secondary)]">
            Kafka Transactional Outbox Dead-Letter Queue (DLQ) replay requires ADMIN or OWNER privileges.
          </Card>
        }
      >
        <Card padding="none">
          <div className="px-4 py-3 border-b border-[var(--border-secondary)] flex items-center justify-between">
            <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">Transactional Outbox Dead-Letter Queue</h2>
            <span className="text-[12px] font-mono text-[var(--text-muted)] tabular-nums">
              {(dlq.data || []).length} event(s)
            </span>
          </div>
          {!(dlq.data || []).length ? (
            <div className="p-6 text-center text-[12.5px] text-[var(--semantic-success)]">
              Zero dead-lettered events. All outbox relays healthy.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-secondary)]">
              {(dlq.data || []).map((item) => (
                <div key={item.id} className="px-4 py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="font-mono text-[12px] text-[var(--text-primary)] truncate">
                      {item.topic} · key={item.aggregateKey} (retries={item.retryCount})
                    </div>
                    <div className="text-[12px] text-[var(--semantic-error)] mt-0.5">{item.failureReason}</div>
                  </div>
                  <Button size="xs" variant="secondary" onClick={() => setReplayTarget(item)}>
                    Replay
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Card>
      </RbacGuard>

      <ConfirmationDialog
        open={Boolean(replayTarget)}
        onClose={() => setReplayTarget(null)}
        onConfirm={() => replayTarget && replayMutation.mutate(replayTarget.id)}
        title="Replay dead-lettered outbox event?"
        description={`Re-enqueues event on topic "${replayTarget?.topic || ''}" with idempotency protection.`}
        tone="primary"
        confirmLabel="Replay Event"
        loading={replayMutation.isPending}
      />
    </div>
  );
}

/* ── TRACE EXPLORER ────────────────────────────────────────────────────── */
interface TraceRecord {
  executionId: string;
  traceId?: string;
  threadId?: string;
  userRequest?: string;
  currentStage: string;
  status: string;
  retryCount: number;
  tokensUsed: number;
  spentUsd?: number;
  createdAt?: string;
}

export function TraceExplorerPage() {
  const traces = useQuery({
    queryKey: ['traces'],
    queryFn: () => api.get<TraceRecord[]>('/api/v1/analytics/traces'),
    refetchInterval: 8000,
  });

  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search, 160);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [dateRange, setDateRange] = useState<DateRangePreset>('all');
  const [selected, setSelected] = useState<TraceRecord | null>(null);

  const detail = useQuery({
    queryKey: ['execution-detail', selected?.executionId],
    queryFn: () =>
      api.get<{
        tasks?: Array<{ id: string; title: string; status?: string; latencyMs?: number }>;
        toolCalls?: Array<{ id: string; toolName: string; status: string; durationMs?: number }>;
      }>(`/api/v1/executions/${selected!.executionId}`),
    enabled: Boolean(selected?.executionId),
  });

  const filtered = useMemo(() => {
    const q = debounced.trim().toLowerCase();
    return (traces.data || []).filter((t) => {
      if (statusFilter !== 'ALL' && t.status.toUpperCase() !== statusFilter) return false;
      if (!isWithinDateRange(t.createdAt, dateRange)) return false;
      return (
        !q ||
        (t.traceId || '').toLowerCase().includes(q) ||
        (t.userRequest || '').toLowerCase().includes(q) ||
        t.currentStage.toLowerCase().includes(q)
      );
    });
  }, [traces.data, debounced, statusFilter, dateRange]);

  const spanTree: TraceSpanNode | null = useMemo(() => {
    if (!selected) return null;
    const tasks = detail.data?.tasks || [];
    const tools = detail.data?.toolCalls || [];
    const totalLatency = tasks.reduce((s, t) => s + (t.latencyMs || 40), 0) || 120;
    return {
      id: selected.executionId,
      name: `workflow · ${selected.currentStage}`,
      kind: 'workflow',
      status: selected.status,
      latencyMs: totalLatency,
      tokens: selected.tokensUsed,
      children: [
        ...tasks.map((t) => ({
          id: t.id,
          name: t.title,
          kind: 'task' as const,
          status: t.status || 'SUCCEEDED',
          latencyMs: t.latencyMs || 45,
        })),
        ...tools.map((tc) => ({
          id: tc.id,
          name: tc.toolName,
          kind: 'tool' as const,
          status: tc.status,
          latencyMs: tc.durationMs || 25,
        })),
      ],
    };
  }, [selected, detail.data]);

  const columns: ColumnDef<TraceRecord>[] = [
    {
      key: 'trace',
      header: 'Trace ID',
      render: (t) => <span className="font-mono text-[12px] text-[var(--accent-primary)]">{(t.traceId || t.executionId).slice(0, 16)}</span>,
    },
    {
      key: 'stage',
      header: 'Stage',
      render: (t) => <span className="font-mono text-[11.5px] text-[var(--text-primary)]">{t.currentStage}</span>,
    },
    { key: 'status', header: 'Status', render: (t) => <StatusBadge status={t.status} compact /> },
    {
      key: 'retries',
      header: 'Retries',
      align: 'right',
      render: (t) => <span className="font-mono tabular-nums">{t.retryCount}</span>,
    },
    {
      key: 'tokens',
      header: 'Tokens',
      align: 'right',
      sortable: true,
      sortValue: (t) => t.tokensUsed,
      render: (t) => <span className="font-mono tabular-nums">{t.tokensUsed.toLocaleString()}</span>,
    },
    {
      key: 'cost',
      header: 'Cost',
      align: 'right',
      sortable: true,
      sortValue: (t) => Number(t.spentUsd || 0),
      render: (t) => <span className="font-mono tabular-nums">{formatCurrency(t.spentUsd, 4)}</span>,
    },
  ];

  if (traces.isLoading) return <LoadingSkeleton rows={4} />;
  if (traces.isError) return <ErrorState message={(traces.error as Error).message} onRetry={() => void traces.refetch()} />;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Trace Explorer"
        subtitle="Distributed OpenTelemetry & Langfuse span waterfall across workflows, agent transitions, and MCP tool calls."
      />

      <FilterPanel search={search} onSearchChange={setSearch} searchPlaceholder="Filter by trace ID, stage, or prompt...">
        <DateRangePicker value={dateRange} onChange={setDateRange} />
        <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-36">
          <option value="ALL">All Statuses</option>
          <option value="SUCCEEDED">Succeeded</option>
          <option value="RUNNING">Running</option>
          <option value="FAILED">Failed</option>
        </Select>
      </FilterPanel>

      <DataTable
        data={filtered}
        columns={columns}
        rowKey={(t) => t.executionId}
        selectedKey={selected?.executionId}
        onRowClick={(t) => setSelected(t)}
        empty={
          <EmptyState
            title="No traces captured yet"
            description="Launch an autonomous workflow to inspect hierarchical span trees, latencies, and token usage."
          />
        }
      />

      {spanTree && (
        <div className="space-y-2">
          <div className="text-[13px] font-semibold text-[var(--text-primary)]">
            Span Waterfall — {selected?.traceId || selected?.executionId}
          </div>
          <TraceTree root={spanTree} />
        </div>
      )}
    </div>
  );
}
