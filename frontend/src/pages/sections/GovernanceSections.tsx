import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Check, X, ExternalLink, Shield } from 'lucide-react';
import { api } from '@/api/client';
import { useAuthStore } from '@/stores/authStore';
import type { ApprovalRecord, AuditEvent, EvaluationResult, HealthSnapshot } from '@/types/apex';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  MetricCard,
  SectionHeader,
  StatusBadge,
} from '@/components/ui';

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
}

interface CostAnalyticsPayload {
  totalSpentUsd?: number;
  tokensByAgent?: Record<string, number>;
  recentTokenUsage?: unknown[];
}

interface OrgMember {
  userId: string;
  fullName: string;
  email: string;
  role: string;
}

/* 11. TRACE EXPLORER */
export function TraceExplorerSection() {
  const traces = useQuery({
    queryKey: ['traces'],
    queryFn: () => api.get<TraceRecord[]>('/api/v1/analytics/traces'),
    refetchInterval: 8000,
  });
  const [search, setSearch] = useState('');

  if (traces.isLoading) return <LoadingState />;
  if (traces.isError) return <ErrorState message={(traces.error as Error).message} />;

  const filtered = (traces.data || []).filter(
    (t) =>
      !search ||
      String(t.userRequest || '').toLowerCase().includes(search.toLowerCase()) ||
      String(t.traceId || '').toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Trace Explorer (OpenTelemetry + Langfuse)"
        subtitle="Search distributed execution traces, LangGraph thread checkpoints, retry counts, and token consumption."
        action={
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by trace ID or prompt..."
            className="rounded-lg bg-white border border-slate-300 px-3 py-1.5 text-xs text-[#0F172A] w-64 focus:border-[#0F172A] focus:outline-none"
          />
        }
      />
      {!filtered.length ? (
        <EmptyState title="No traces available" description="Launch a workflow execution to capture end-to-end OpenTelemetry and Langfuse traces." />
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2 pr-3 font-semibold">Trace ID</th>
                  <th className="py-2 pr-3 font-semibold">LangGraph Thread</th>
                  <th className="py-2 pr-3 font-semibold">Stage</th>
                  <th className="py-2 pr-3 font-semibold">Status</th>
                  <th className="py-2 pr-3 font-semibold">Retries</th>
                  <th className="py-2 font-semibold">Tokens / USD</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {filtered.map((t) => (
                  <tr key={t.executionId} className="hover:bg-[#F7F8FA]">
                    <td className="py-2.5 pr-3 text-teal-700 font-medium">{(t.traceId || '').slice(0, 16)}</td>
                    <td className="py-2.5 pr-3 text-slate-500">{(t.threadId || '').slice(0, 24)}</td>
                    <td className="py-2.5 pr-3 text-[#0F172A]">{t.currentStage}</td>
                    <td className="py-2.5 pr-3"><StatusBadge status={t.status} /></td>
                    <td className="py-2.5 pr-3 text-slate-600">{t.retryCount}</td>
                    <td className="py-2.5 text-[#0F172A]">{t.tokensUsed} / ${Number(t.spentUsd || 0).toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

/* 12. EVALUATION CENTER */
export function EvaluationCenterSection() {
  const evals = useQuery({
    queryKey: ['evaluations'],
    queryFn: () => api.get<EvaluationResult[]>('/api/v1/evaluations'),
    refetchInterval: 8000,
  });

  if (evals.isLoading) return <LoadingState />;
  if (evals.isError) return <ErrorState message={(evals.error as Error).message} />;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Evaluation Center"
        subtitle="Deterministic correctness gates, DeepEval metrics, baseline regression tracking, and latency/cost verification."
      />
      {!evals.data?.length ? (
        <EmptyState title="No evaluation results yet" description="Completed quality evaluations from the Evaluation Agent will appear here." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {evals.data.map((ev) => (
            <Card key={ev.id} className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-indigo-700 font-medium">{ev.datasetName} · {ev.evaluatorType}</span>
                <StatusBadge status={ev.passed ? 'PASSED' : 'FAILED'} />
              </div>
              <div className="text-sm font-semibold text-[#0F172A]">{ev.metricName}</div>
              <div className="flex items-center gap-4 text-xs font-mono">
                <span className="text-emerald-700 font-semibold">Score: {(ev.score * 100).toFixed(1)}%</span>
                <span className="text-slate-500">Threshold: {(ev.threshold * 100).toFixed(0)}%</span>
                {ev.baselineScore != null && (
                  <span className="text-slate-500">Baseline: {(ev.baselineScore * 100).toFixed(0)}%</span>
                )}
              </div>
              {ev.reasoning && <p className="text-xs text-slate-600">{ev.reasoning}</p>}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

/* 13. COST ANALYTICS */
export function CostAnalyticsSection() {
  const costs = useQuery({
    queryKey: ['costs'],
    queryFn: () => api.get<CostAnalyticsPayload>('/api/v1/analytics/costs'),
    refetchInterval: 10000,
  });

  if (costs.isLoading) return <LoadingState />;
  if (costs.isError) return <ErrorState message={(costs.error as Error).message} />;

  const agentData = Object.entries(costs.data?.tokensByAgent || {}).map(([agent, tokens]) => ({
    agent,
    tokens: Number(tokens),
  }));

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Cost & Token Analytics"
        subtitle="Real persisted token usage and USD cost ledger broken down by specialist agent department and LLM provider."
      />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <MetricCard label="Total Recorded Spend" value={`$${Number(costs.data?.totalSpentUsd || 0).toFixed(4)}`} accent="cyan" />
        <MetricCard label="Active Agent Departments Billed" value={agentData.length} accent="indigo" />
        <MetricCard label="Recorded Inference Events" value={costs.data?.recentTokenUsage?.length || 0} accent="emerald" />
      </div>

      <Card>
        <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-4">Tokens by Agent Department</div>
        {!agentData.length ? (
          <EmptyState title="No token consumption recorded yet" description="Execute a workflow to populate real token burn charts." />
        ) : (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={agentData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="agent" stroke="#64748B" fontSize={12} />
                <YAxis stroke="#64748B" fontSize={12} />
                <Tooltip contentStyle={{ backgroundColor: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: 10, fontSize: 12, color: '#0F172A' }} />
                <Bar dataKey="tokens" fill="#0F766E" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>
    </div>
  );
}

/* 14. APPROVAL CENTER */
export function ApprovalCenterSection() {
  const qc = useQueryClient();
  const approvals = useQuery({
    queryKey: ['approvals'],
    queryFn: () => api.get<ApprovalRecord[]>('/api/v1/approvals'),
    refetchInterval: 4000,
  });
  const [commentById, setCommentById] = useState<Record<string, string>>({});

  const decide = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'APPROVED' | 'REJECTED' }) =>
      api.post(`/api/v1/approvals/${id}/decision`, {
        decision,
        comment: commentById[id] || `${decision} from APEX Approval Center`,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['approvals'] });
      qc.invalidateQueries({ queryKey: ['executions'] });
      qc.invalidateQueries({ queryKey: ['overview'] });
    },
  });

  if (approvals.isLoading) return <LoadingState />;
  if (approvals.isError) return <ErrorState message={(approvals.error as Error).message} />;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Approval Center (Human-in-the-Loop)"
        subtitle="Consequential actions (CREATE_PR, DEPLOY_STAGING, EXECUTE_RECOVERY) pause LangGraph execution until RBAC-authorized review."
      />
      {!approvals.data?.length ? (
        <EmptyState title="No approval requests yet" description="When an execution reaches HUMAN_APPROVAL, the diff and verification reports will queue here." />
      ) : (
        <div className="space-y-4">
          {approvals.data.map((a) => (
            <Card key={a.id} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <StatusBadge status={a.status} />
                  <span className="font-mono text-xs px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 font-semibold">{a.actionType}</span>
                  <StatusBadge status={a.riskLevel} />
                </div>
                <span className="text-[11px] font-mono text-slate-500">
                  Requested by: {a.requestedByAgentCode || 'orchestrator'}
                </span>
              </div>
              <p className="text-sm text-[#0F172A]">{a.summary}</p>
              {a.status === 'PENDING' && (
                <div className="flex flex-col sm:flex-row gap-2 pt-3 border-t border-slate-100">
                  <input
                    value={commentById[a.id] || ''}
                    onChange={(e) => setCommentById((p) => ({ ...p, [a.id]: e.target.value }))}
                    placeholder="Optional reviewer comment (recorded in audit log)..."
                    className="flex-1 rounded-lg bg-[#F7F8FA] border border-slate-200 px-3 py-1.5 text-xs text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
                  />
                  <Button
                    size="sm"
                    variant="success"
                    onClick={() => decide.mutate({ id: a.id, decision: 'APPROVED' })}
                    disabled={decide.isPending}
                  >
                    <Check className="w-3.5 h-3.5" /> Approve &amp; Resume
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => decide.mutate({ id: a.id, decision: 'REJECTED' })}
                    disabled={decide.isPending}
                  >
                    <X className="w-3.5 h-3.5" /> Reject
                  </Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

/* 15. AUDIT LOGS */
export function AuditLogsSection() {
  const logs = useQuery({
    queryKey: ['audit-logs'],
    queryFn: () => api.get<AuditEvent[]>('/api/v1/audit-logs'),
    refetchInterval: 8000,
  });
  const [filter, setFilter] = useState('');

  if (logs.isLoading) return <LoadingState />;
  if (logs.isError) return <ErrorState message={(logs.error as Error).message} />;

  const filtered = (logs.data || []).filter(
    (l) => !filter || l.action.toLowerCase().includes(filter.toLowerCase()) || l.resourceType.toLowerCase().includes(filter.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Immutable Audit Logs"
        subtitle="Secret-redacted chronological trail of all user, agent, and system actions across the Control Plane."
        action={
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter action or resource..."
            className="rounded-lg bg-white border border-slate-300 px-3 py-1.5 text-xs text-[#0F172A] w-56 focus:border-[#0F172A] focus:outline-none"
          />
        }
      />
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2 pr-3 font-semibold">Timestamp</th>
                <th className="py-2 pr-3 font-semibold">Actor</th>
                <th className="py-2 pr-3 font-semibold">Action</th>
                <th className="py-2 pr-3 font-semibold">Resource</th>
                <th className="py-2 font-semibold">Outcome</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono">
              {filtered.map((ev) => (
                <tr key={ev.id} className="hover:bg-[#F7F8FA]">
                  <td className="py-2 pr-3 text-slate-500">{new Date(ev.createdAt).toLocaleString()}</td>
                  <td className="py-2 pr-3 text-slate-700">{ev.actorType}:{ev.actorId.slice(0, 10)}</td>
                  <td className="py-2 pr-3 text-indigo-700 font-medium">{ev.action}</td>
                  <td className="py-2 pr-3 text-slate-700">{ev.resourceType}</td>
                  <td className="py-2"><StatusBadge status={ev.outcome} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

/* 16. SETTINGS */
export function SettingsSection() {
  const { user, organizationName } = useAuthStore();
  const members = useQuery({
    queryKey: ['org-members'],
    queryFn: () => api.get<OrgMember[]>('/api/v1/auth/organization/members'),
  });
  const health = useQuery({
    queryKey: ['health'],
    queryFn: () => api.get<HealthSnapshot>('/api/v1/health'),
  });

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Settings & Governance"
        subtitle="Organization RBAC roster, service health diagnostics, and OpenAPI documentation."
      />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
            <Shield className="w-4 h-4 text-emerald-700" /> Organization &amp; Identity
          </div>
          <div className="text-xs text-slate-600 space-y-1 font-mono">
            <div>Organization: {organizationName}</div>
            <div>Signed in as: {user?.fullName} ({user?.email})</div>
            <div>RBAC Role: {user?.role}</div>
          </div>
          <a
            href="/swagger-ui.html"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-xs text-emerald-700 font-semibold hover:underline pt-1"
          >
            Open Control Plane Swagger / OpenAPI 3 Docs <ExternalLink className="w-3 h-3" />
          </a>
        </Card>

        <Card className="space-y-2.5">
          <div className="text-sm font-semibold text-[#0F172A]">Runtime Connectivity</div>
          <div className="text-xs font-mono space-y-2 text-slate-600">
            <div className="flex justify-between items-center">
              <span>Control Plane (Spring Boot 4)</span>
              <StatusBadge status={health.data?.status || 'CHECKING'} />
            </div>
            <div className="flex justify-between items-center">
              <span>AI Execution Plane (FastAPI + LangGraph)</span>
              <StatusBadge status={health.data?.aiEngineReachable ? 'ACTIVE' : 'OFFLINE'} />
            </div>
          </div>
        </Card>
      </div>

      <Card className="space-y-3">
        <div className="text-sm font-semibold text-[#0F172A]">Organization RBAC Members</div>
        <div className="divide-y divide-slate-100 text-xs">
          {(members.data || []).map((m) => (
            <div key={m.userId} className="py-2.5 flex items-center justify-between">
              <div>
                <div className="font-semibold text-[#0F172A]">{m.fullName}</div>
                <div className="text-slate-500 font-mono">{m.email}</div>
              </div>
              <StatusBadge status={m.role} />
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
