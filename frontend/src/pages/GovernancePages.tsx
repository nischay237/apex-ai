import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BookOpen, ExternalLink, Keyboard, Plus, Shield } from 'lucide-react';
import { api } from '@/api/client';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';
import type { ApprovalRecord, AuditEvent, HealthSnapshot, Project } from '@/types/apex';
import {
  ApprovalCard,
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
  LogViewer,
  MetricCard,
  Modal,
  PageHeader,
  Select,
  StatusBadge,
  type ColumnDef,
} from '@/components/ui';
import {
  formatCurrency,
  formatRelativeTime,
  isWithinDateRange,
  useDebouncedValue,
  type DateRangePreset,
} from '@/utils/formatters';

/* ── COST ANALYTICS ────────────────────────────────────────────────────── */
interface CostPayload {
  totalSpentUsd?: number;
  tokensByAgent?: Record<string, number>;
  recentTokenUsage?: Array<{
    id?: string;
    agentCode?: string;
    modelProvider?: string;
    modelName?: string;
    totalTokens?: number;
    costUsd?: number;
    recordedAt?: string;
  }>;
}

export function CostAnalyticsPage() {
  const costs = useQuery({
    queryKey: ['costs'],
    queryFn: () => api.get<CostPayload>('/api/v1/analytics/costs'),
    refetchInterval: 10000,
  });
  const projects = useQuery({ queryKey: ['projects'], queryFn: () => api.get<Project[]>('/api/v1/projects') });

  const [dateRange, setDateRange] = useState<DateRangePreset>('all');
  const [agentFilter, setAgentFilter] = useState('ALL');

  if (costs.isLoading) return <LoadingSkeleton rows={4} />;
  if (costs.isError) return <ErrorState message={(costs.error as Error).message} onRetry={() => void costs.refetch()} />;

  const agentData = Object.entries(costs.data?.tokensByAgent || {})
    .filter(([a]) => agentFilter === 'ALL' || a === agentFilter)
    .map(([agent, tokens]) => ({ agent, tokens: Number(tokens) }));

  const usageRows = (costs.data?.recentTokenUsage || []).filter(
    (u) =>
      (agentFilter === 'ALL' || u.agentCode === agentFilter) &&
      isWithinDateRange(u.recordedAt, dateRange)
  );

  const totalBudget = (projects.data || []).reduce((s, p) => s + Number(p.monthlyBudgetUsd || 0), 0);
  const totalSpent = Number(costs.data?.totalSpentUsd || 0);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Cost Analytics"
        subtitle="Persisted model expenditure, token distribution per agent department, and workspace budget thresholds."
        action={
          <>
            <DateRangePicker value={dateRange} onChange={setDateRange} />
            <Select value={agentFilter} onChange={(e) => setAgentFilter(e.target.value)} className="w-40">
              <option value="ALL">All Agents</option>
              {Object.keys(costs.data?.tokensByAgent || {}).map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </Select>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <MetricCard label="Total Model Expenditure" value={formatCurrency(totalSpent, 4)} tone="accent" />
        <MetricCard
          label="Combined Monthly Budget"
          value={formatCurrency(totalBudget, 0)}
          sublabel={totalBudget > 0 ? `${((totalSpent / totalBudget) * 100).toFixed(2)}% utilized` : 'No project budget set'}
        />
        <MetricCard label="Recorded Inference Events" value={usageRows.length} />
      </div>

      <Card className="space-y-3">
        <div className="text-[13.5px] font-semibold text-[var(--text-primary)]">Token Consumption by Agent</div>
        {!agentData.length ? (
          <EmptyState
            title="No token usage recorded yet"
            description="Persisted token metrics populate automatically as workflows execute."
          />
        ) : (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={agentData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-secondary)" />
                <XAxis dataKey="agent" stroke="var(--text-muted)" fontSize={12} />
                <YAxis stroke="var(--text-muted)" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--bg-elevated)',
                    border: '1px solid var(--border-primary)',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="tokens" fill="#7C8CFF" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>
    </div>
  );
}

/* ── APPROVAL CENTER ───────────────────────────────────────────────────── */
export function ApprovalCenterPage() {
  const qc = useQueryClient();
  const { pushToast } = useUiStore();
  const approvals = useQuery({
    queryKey: ['approvals'],
    queryFn: () => api.get<ApprovalRecord[]>('/api/v1/approvals'),
    refetchInterval: 4000,
  });

  const [statusFilter, setStatusFilter] = useState<'PENDING' | 'ALL' | 'APPROVED' | 'REJECTED'>('PENDING');
  const [commentById, setCommentById] = useState<Record<string, string>>({});
  const [pendingAction, setPendingAction] = useState<{
    approval: ApprovalRecord;
    decision: 'APPROVED' | 'REJECTED';
    label: string;
  } | null>(null);

  const decide = useMutation({
    mutationFn: ({ id, decision, comment }: { id: string; decision: 'APPROVED' | 'REJECTED'; comment: string }) =>
      api.post(`/api/v1/approvals/${id}/decision`, { decision, comment }),
    onSuccess: (_, vars) => {
      void qc.invalidateQueries({ queryKey: ['approvals'] });
      void qc.invalidateQueries({ queryKey: ['executions'] });
      void qc.invalidateQueries({ queryKey: ['overview'] });
      setPendingAction(null);
      pushToast({
        tone: vars.decision === 'APPROVED' ? 'success' : 'warning',
        title: `Approval ${vars.decision.toLowerCase()}`,
      });
    },
    onError: (err) => {
      pushToast({ tone: 'error', title: 'Decision failed', description: err instanceof Error ? err.message : String(err) });
    },
  });

  if (approvals.isLoading) return <LoadingSkeleton rows={3} />;
  if (approvals.isError) return <ErrorState message={(approvals.error as Error).message} onRetry={() => void approvals.refetch()} />;

  const filtered = (approvals.data || []).filter(
    (a) => statusFilter === 'ALL' || a.status.toUpperCase() === statusFilter
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Approvals"
        subtitle="Human-in-the-loop inbox for consequential PR, staging deployment, and incident recovery checkpoints."
        action={
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'PENDING' | 'ALL' | 'APPROVED' | 'REJECTED')}
            className="w-40"
          >
            <option value="PENDING">Pending only</option>
            <option value="ALL">All requests</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
          </Select>
        }
      />

      {!filtered.length ? (
        <EmptyState
          title="No approval requests in this queue"
          description="When a workflow pauses at a HUMAN_APPROVAL checkpoint, attached diffs and verification evidence will queue here."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((a) => (
            <ApprovalCard
              key={a.id}
              approval={a}
              comment={commentById[a.id] || ''}
              onCommentChange={(val) => setCommentById((p) => ({ ...p, [a.id]: val }))}
              disabled={decide.isPending}
              onApprove={() => setPendingAction({ approval: a, decision: 'APPROVED', label: 'Approve & Resume' })}
              onReject={() => setPendingAction({ approval: a, decision: 'REJECTED', label: 'Reject Checkpoint' })}
              onRequestChanges={() =>
                setPendingAction({ approval: a, decision: 'REJECTED', label: 'Request Changes' })
              }
            />
          ))}
        </div>
      )}

      <ConfirmationDialog
        open={Boolean(pendingAction)}
        onClose={() => setPendingAction(null)}
        onConfirm={() =>
          pendingAction &&
          decide.mutate({
            id: pendingAction.approval.id,
            decision: pendingAction.decision,
            comment:
              commentById[pendingAction.approval.id] ||
              `${pendingAction.label} from APEX Approval Center`,
          })
        }
        title={`${pendingAction?.label || 'Confirm decision'} (${pendingAction?.approval.actionType || ''})?`}
        description={pendingAction?.approval.summary || ''}
        consequence={
          pendingAction?.decision === 'APPROVED'
            ? 'Signed HMAC callback resumes the suspended LangGraph execution immediately.'
            : 'Halts execution at the checkpoint and logs your rejection comment immutably.'
        }
        tone={pendingAction?.decision === 'APPROVED' ? 'success' : 'danger'}
        confirmLabel={pendingAction?.label}
        loading={decide.isPending}
      />
    </div>
  );
}

/* ── AUDIT LOGS ────────────────────────────────────────────────────────── */
export function AuditLogsPage() {
  const logs = useQuery({
    queryKey: ['audit-logs'],
    queryFn: () => api.get<AuditEvent[]>('/api/v1/audit-logs'),
    refetchInterval: 8000,
  });

  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search, 160);
  const [dateRange, setDateRange] = useState<DateRangePreset>('all');
  const [selected, setSelected] = useState<AuditEvent | null>(null);

  const filtered = useMemo(() => {
    const q = debounced.trim().toLowerCase();
    return (logs.data || []).filter((ev) => {
      if (!isWithinDateRange(ev.createdAt, dateRange)) return false;
      return (
        !q ||
        ev.action.toLowerCase().includes(q) ||
        ev.resourceType.toLowerCase().includes(q) ||
        ev.actorType.toLowerCase().includes(q)
      );
    });
  }, [logs.data, debounced, dateRange]);

  const columns: ColumnDef<AuditEvent>[] = [
    {
      key: 'time',
      header: 'Timestamp',
      sortable: true,
      sortValue: (e) => Date.parse(e.createdAt),
      render: (e) => <span className="font-mono text-[11.5px] text-[var(--text-muted)]">{formatRelativeTime(e.createdAt)}</span>,
    },
    {
      key: 'actor',
      header: 'Actor',
      render: (e) => <span className="font-mono text-[12px] text-[var(--text-secondary)]">{e.actorType}:{e.actorId.slice(0, 10)}</span>,
    },
    {
      key: 'action',
      header: 'Action',
      sortable: true,
      sortValue: (e) => e.action,
      render: (e) => <span className="font-mono text-[12px] text-[var(--accent-primary)]">{e.action}</span>,
    },
    {
      key: 'resource',
      header: 'Resource',
      render: (e) => <span className="font-mono text-[12px] text-[var(--text-primary)]">{e.resourceType}</span>,
    },
    { key: 'outcome', header: 'Outcome', render: (e) => <StatusBadge status={e.outcome} compact /> },
  ];

  if (logs.isLoading) return <LoadingSkeleton rows={5} />;
  if (logs.isError) return <ErrorState message={(logs.error as Error).message} onRetry={() => void logs.refetch()} />;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Audit Logs"
        subtitle="Secret-redacted chronological ledger of user, agent, tool, approval, and deployment operations."
      />

      <FilterPanel search={search} onSearchChange={setSearch} searchPlaceholder="Search actions, actors, or resources...">
        <DateRangePicker value={dateRange} onChange={setDateRange} />
      </FilterPanel>

      <DataTable
        data={filtered}
        columns={columns}
        rowKey={(e) => e.id}
        onRowClick={(e) => setSelected(e)}
        pageSize={12}
        empty={<EmptyState title="No audit events match filter" description="All Control Plane state changes are recorded automatically." />}
      />

      <Drawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.action || ''}
        subtitle={selected ? `trace: ${selected.traceId || 'none'} · ${new Date(selected.createdAt).toLocaleString()}` : ''}
      >
        {selected && (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <StatusBadge status={selected.outcome} />
              <span className="font-mono text-[12px] text-[var(--text-secondary)]">
                {selected.actorType} · {selected.resourceType}:{selected.resourceId}
              </span>
            </div>
            <LogViewer title="Redacted metadata JSON" content={selected.metadataRedactedJson || '{}'} />
          </div>
        )}
      </Drawer>
    </div>
  );
}

/* ── ARCHITECTURE & ENGINEERING INSIGHTS (Documentation / Help) ────────── */
export function ArchitectureInsightsPage({ mode = 'docs' }: { mode?: 'docs' | 'help' }) {
  return (
    <div className="space-y-5">
      <PageHeader
        title={mode === 'help' ? 'Help & Keyboard Shortcuts' : 'Architecture & Engineering Insights'}
        subtitle={
          mode === 'help'
            ? 'Navigation shortcuts, operational troubleshooting, and documentation entry points.'
            : 'System boundaries, architectural trade-offs, engineering challenges solved, and verified reliability telemetry.'
        }
      />

      {mode === 'help' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card className="space-y-3">
            <div className="flex items-center gap-2 text-[14px] font-semibold text-[var(--text-primary)]">
              <Keyboard className="w-4 h-4 text-[var(--accent-primary)]" /> Keyboard Navigation
            </div>
            <dl className="space-y-2 text-[12.5px]">
              {[
                ['Ctrl / ⌘ + K', 'Open global search & command palette'],
                ['Esc', 'Close active modal, drawer, or palette'],
                ['↑ / ↓ / Enter', 'Navigate and jump inside command palette'],
                ['Tab / Shift+Tab', 'Move focus across interactive controls'],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between py-1.5 border-b border-[var(--border-secondary)]">
                  <dt className="font-mono text-[12px] text-[var(--text-primary)]">{k}</dt>
                  <dd className="text-[var(--text-secondary)]">{v}</dd>
                </div>
              ))}
            </dl>
          </Card>

          <Card className="space-y-3 text-[12.5px] text-[var(--text-secondary)]">
            <div className="flex items-center gap-2 text-[14px] font-semibold text-[var(--text-primary)]">
              <BookOpen className="w-4 h-4 text-[var(--accent-primary)]" /> API &amp; Runbook References
            </div>
            <p>
              Inspect live OpenAPI 3 schemas, disaster recovery runbooks, and OWASP ASVS 5.0 security verification matrices directly in the repository.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <a href="/swagger-ui.html" target="_blank" rel="noreferrer" className="text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1">
                Swagger / OpenAPI 3 <ExternalLink className="w-3 h-3" />
              </a>
              <a href="https://github.com/nischay237/apex-ai/tree/main/docs" target="_blank" rel="noreferrer" className="text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1">
                Repository Docs <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </Card>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="space-y-2.5">
              <h2 className="text-[14.5px] font-semibold text-[var(--text-primary)]">Service &amp; Security Boundaries</h2>
              <ul className="space-y-1.5 text-[12.5px] text-[var(--text-secondary)]">
                <li>• <strong className="text-[var(--text-primary)]">Java 21 Control Plane</strong>: Owns Argon2id auth, 6-role RBAC, PostgreSQL RLS, Flyway V1–V9, Transactional Outbox/DLQ, and Resilience4j circuit breaking.</li>
                <li>• <strong className="text-[var(--text-primary)]">Python 3.13 AI Engine</strong>: Runs stateful LangGraph workflows, Hybrid RAG (Vector + BM25 + RRF + Reranker), AST Repository Intelligence Graph, and deterministic security scanners.</li>
                <li>• <strong className="text-[var(--text-primary)]">Isolated Sandbox Orchestrator</strong>: Physically separated from AI Engine (zero <code className="font-mono">/var/run/docker.sock</code> in AI Engine), enforcing seccomp, <code className="font-mono">--network=none</code>, <code className="font-mono">--cap-drop=ALL</code>, and UID 10001.</li>
              </ul>
            </Card>

            <Card className="space-y-2.5">
              <h2 className="text-[14.5px] font-semibold text-[var(--text-primary)]">Key Architecture Decisions (ADRs 0001–0008)</h2>
              <ul className="space-y-1.5 text-[12.5px] text-[var(--text-secondary)]">
                <li>• <strong className="text-[var(--text-primary)]">Java + Python Split</strong>: Strong transactional/security ecosystem for Control Plane paired with native LangGraph/AST/ML libraries for AI Execution.</li>
                <li>• <strong className="text-[var(--text-primary)]">LangGraph over Linear Chains</strong>: Native <code className="font-mono">interrupt()</code> human gates, bounded self-healing repair loops, and durable crash-restart checkpoints.</li>
                <li>• <strong className="text-[var(--text-primary)]">Separation of Duties</strong>: Independent Reviewer enforces <code className="font-mono">reviewer != author</code>; deterministic SAST/secret scanners override LLM verdicts.</li>
                <li>• <strong className="text-[var(--text-primary)]">Six-State Evidence Honesty</strong>: Separates PASSED, FAILED, NEEDS_REVIEW, NOT_EXECUTED, NOT_CONFIGURED, and UNAVAILABLE.</li>
              </ul>
            </Card>
          </div>

          <Card className="space-y-2.5">
            <h2 className="text-[14.5px] font-semibold text-[var(--text-primary)]">Real Engineering Challenges Solved</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[12px]">
              {[
                ['Agent Loops & Budget Burn', 'Bounded iteration caps, idempotency keys, and hard USD/token ceilings halt runaway retries before side effects duplicate.'],
                ['Untrusted Code & Prompt Injection', 'Zero Docker socket in AI Engine, 8/8 sandbox escape tests, and 110-case indirect prompt-injection benchmark (1.00 F1, 0% FPR).'],
                ['Partial Failure Recovery', 'SQLite WAL durable checkpoints survive restarts; Transactional Outbox + exponential backoff + Admin DLQ replay prevent dropped events.'],
              ].map(([t, d]) => (
                <div key={t} className="rounded-[8px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] p-3 space-y-1">
                  <div className="font-semibold text-[var(--text-primary)]">{t}</div>
                  <p className="text-[var(--text-secondary)]">{d}</p>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

/* ── SETTINGS ──────────────────────────────────────────────────────────── */
interface OrgMember {
  userId: string;
  fullName: string;
  email: string;
  role: string;
}

export function SettingsPage() {
  const qc = useQueryClient();
  const { user, organizationName } = useAuthStore();
  const { pushToast } = useUiStore();

  const members = useQuery({
    queryKey: ['org-members'],
    queryFn: () => api.get<OrgMember[]>('/api/v1/auth/organization/members'),
  });
  const health = useQuery({
    queryKey: ['system-health'],
    queryFn: () => api.get<HealthSnapshot>('/api/v1/health'),
  });

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState('DEVELOPER');
  const [invitePass, setInvitePass] = useState('ApexMember#2026');

  const inviteMutation = useMutation({
    mutationFn: () =>
      api.post('/api/v1/auth/organization/members', {
        email: inviteEmail.trim(),
        fullName: inviteName.trim(),
        password: invitePass,
        role: inviteRole,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['org-members'] });
      setInviteOpen(false);
      setInviteEmail('');
      setInviteName('');
      pushToast({ tone: 'success', title: 'Organization member provisioned' });
    },
    onError: (err) => {
      pushToast({ tone: 'error', title: 'Member creation failed', description: err instanceof Error ? err.message : String(err) });
    },
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Settings"
        subtitle="Organization identity, 6-role RBAC roster, service connectivity, and OpenAPI reference."
        action={
          <Button size="sm" onClick={() => setInviteOpen(true)}>
            <Plus className="w-3.5 h-3.5" /> Add Member
          </Button>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="space-y-2.5 text-[12.5px]">
          <div className="flex items-center gap-2 text-[14px] font-semibold text-[var(--text-primary)]">
            <Shield className="w-4 h-4 text-[var(--accent-primary)]" /> Organization &amp; Identity
          </div>
          <div className="font-mono text-[12px] text-[var(--text-secondary)] space-y-1">
            <div>Organization: {organizationName}</div>
            <div>Account: {user?.fullName} ({user?.email})</div>
            <div>Role: {user?.role}</div>
          </div>
          <a href="/swagger-ui.html" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[12px] text-[var(--accent-primary)] hover:underline pt-1">
            Open Control Plane OpenAPI 3 Docs <ExternalLink className="w-3 h-3" />
          </a>
        </Card>

        <Card className="space-y-2.5 text-[12.5px]">
          <div className="text-[14px] font-semibold text-[var(--text-primary)]">Runtime Services</div>
          <div className="space-y-2 font-mono text-[12px] text-[var(--text-secondary)]">
            <div className="flex justify-between items-center">
              <span>Control Plane (Spring Boot 4)</span>
              <StatusBadge status={health.data?.status || 'CHECKING'} compact />
            </div>
            <div className="flex justify-between items-center">
              <span>AI Execution Plane (FastAPI + LangGraph)</span>
              <StatusBadge status={health.data?.aiEngineReachable ? 'CONNECTED' : 'OFFLINE'} compact />
            </div>
          </div>
        </Card>
      </div>

      <Card padding="none">
        <div className="px-4 py-3 border-b border-[var(--border-secondary)] text-[14px] font-semibold text-[var(--text-primary)]">
          Organization RBAC Roster ({(members.data || []).length})
        </div>
        <div className="divide-y divide-[var(--border-secondary)]">
          {(members.data || []).map((m) => (
            <div key={m.userId} className="px-4 py-2.5 flex items-center justify-between text-[12.5px]">
              <div>
                <div className="font-medium text-[var(--text-primary)]">{m.fullName}</div>
                <div className="font-mono text-[11.5px] text-[var(--text-muted)]">{m.email}</div>
              </div>
              <StatusBadge status={m.role} compact />
            </div>
          ))}
        </div>
      </Card>

      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Provision Organization Member"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setInviteOpen(false)}>Cancel</Button>
            <Button size="sm" onClick={() => inviteMutation.mutate()} disabled={!inviteEmail.trim() || !inviteName.trim() || inviteMutation.isPending}>
              Create Member
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="block text-[12px] text-[var(--text-secondary)] mb-1">Full Name</label>
            <Input value={inviteName} onChange={(e) => setInviteName(e.target.value)} />
          </div>
          <div>
            <label className="block text-[12px] text-[var(--text-secondary)] mb-1">Work Email</label>
            <Input type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] text-[var(--text-secondary)] mb-1">RBAC Role</label>
              <Select value={inviteRole} onChange={(e) => setInviteRole(e.target.value)}>
                <option value="ADMIN">ADMIN</option>
                <option value="REVIEWER">REVIEWER</option>
                <option value="DEVELOPER">DEVELOPER</option>
                <option value="VIEWER">VIEWER</option>
              </Select>
            </div>
            <div>
              <label className="block text-[12px] text-[var(--text-secondary)] mb-1">Initial Password</label>
              <Input type="password" value={invitePass} onChange={(e) => setInvitePass(e.target.value)} />
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
