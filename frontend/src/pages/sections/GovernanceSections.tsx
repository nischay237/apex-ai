import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Check, X, ExternalLink, Shield } from 'lucide-react';
import { api } from '@/api/client';
import { useAuthStore } from '@/stores/authStore';
import type { ApprovalRecord, AuditEvent, EvaluationResult } from '@/types/apex';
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

/* 11. TRACE EXPLORER */
export function TraceExplorerSection() {
  const traces = useQuery({
    queryKey: ['traces'],
    queryFn: () => api.get<any[]>('/api/v1/analytics/traces'),
    refetchInterval: 8000,
  });
  const [search, setSearch] = useState('');

  if (traces.isLoading) return <LoadingState />;
  if (traces.isError) return <ErrorState message={(traces.error as Error).message} />;

  const filtered = (traces.data || []).filter(
    (t) =>
      !search ||
      String(t.userRequest).toLowerCase().includes(search.toLowerCase()) ||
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
            className="rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs text-slate-100 w-64"
          />
        }
      />
      {!filtered.length ? (
        <EmptyState title="No traces available" description="Launch a workflow execution to capture end-to-end OpenTelemetry and Langfuse traces." />
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2 pr-3">Trace ID</th>
                  <th className="py-2 pr-3">LangGraph Thread</th>
                  <th className="py-2 pr-3">Stage</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Retries</th>
                  <th className="py-2">Tokens / USD</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 font-mono">
                {filtered.map((t) => (
                  <tr key={t.executionId} className="hover:bg-slate-800/30">
                    <td className="py-2.5 pr-3 text-cyan-300">{(t.traceId || '').slice(0, 16)}</td>
                    <td className="py-2.5 pr-3 text-slate-400">{(t.threadId || '').slice(0, 24)}</td>
                    <td className="py-2.5 pr-3 text-slate-200">{t.currentStage}</td>
                    <td className="py-2.5 pr-3"><StatusBadge status={t.status} /></td>
                    <td className="py-2.5 pr-3 text-slate-300">{t.retryCount}</td>
                    <td className="py-2.5 text-slate-200">{t.tokensUsed} / ${Number(t.spentUsd || 0).toFixed(4)}</td>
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
                <span className="font-mono text-xs text-indigo-300">{ev.datasetName} · {ev.evaluatorType}</span>
                <StatusBadge status={ev.passed ? 'PASSED' : 'FAILED'} />
              </div>
              <div className="text-sm font-semibold text-slate-100">{ev.metricName}</div>
              <div className="flex items-center gap-4 text-xs font-mono">
                <span className="text-emerald-300">Score: {(ev.score * 100).toFixed(1)}%</span>
                <span className="text-slate-400">Threshold: {(ev.threshold * 100).toFixed(0)}%</span>
                {ev.baselineScore != null && (
                  <span className="text-slate-400">Baseline: {(ev.baselineScore * 100).toFixed(0)}%</span>
                )}
              </div>
              {ev.reasoning && <p className="text-xs text-slate-400">{ev.reasoning}</p>}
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
    queryFn: () => api.get<any>('/api/v1/analytics/costs'),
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
        <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-4">Tokens by Agent Department</div>
        {!agentData.length ? (
          <EmptyState title="No token consumption recorded yet" description="Execute a workflow to populate real token burn charts." />
        ) : (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={agentData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="agent" stroke="#94a3b8" fontSize={12} />
                <YAxis stroke="#94a3b8" fontSize={12} />
                <Tooltip contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #334155', fontSize: 12 }} />
                <Bar dataKey="tokens" fill="#6366f1" radius={[6, 6, 0, 0]} />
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
                  <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-800 text-amber-300">{a.actionType}</span>
                  <StatusBadge status={a.riskLevel} />
                </div>
                <span className="text-[11px] font-mono text-slate-400">
                  Requested by: {a.requestedByAgentCode || 'orchestrator'}
                </span>
              </div>
              <p className="text-sm text-slate-200">{a.summary}</p>
              {a.status === 'PENDING' && (
                <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-800">
                  <input
                    value={commentById[a.id] || ''}
                    onChange={(e) => setCommentById((p) => ({ ...p, [a.id]: e.target.value }))}
                    placeholder="Optional reviewer comment (recorded in audit log)..."
                    className="flex-1 rounded-lg bg-slate-950 border border-slate-800 px-3 py-1.5 text-xs text-slate-100"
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
            className="rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs text-slate-100 w-56"
          />
        }
      />
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-2 pr-3">Timestamp</th>
                <th className="py-2 pr-3">Actor</th>
                <th className="py-2 pr-3">Action</th>
                <th className="py-2 pr-3">Resource</th>
                <th className="py-2">Outcome</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 font-mono">
              {filtered.map((ev) => (
                <tr key={ev.id}>
                  <td className="py-2 pr-3 text-slate-400">{new Date(ev.createdAt).toLocaleString()}</td>
                  <td className="py-2 pr-3 text-slate-300">{ev.actorType}:{ev.actorId.slice(0, 10)}</td>
                  <td className="py-2 pr-3 text-indigo-300">{ev.action}</td>
                  <td className="py-2 pr-3 text-slate-300">{ev.resourceType}</td>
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
    queryFn: () => api.get<any[]>('/api/v1/auth/organization/members'),
  });
  const health = useQuery({
    queryKey: ['health'],
    queryFn: () => api.get<any>('/api/v1/health'),
  });

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Settings & Governance"
        subtitle="Organization RBAC roster, service health diagnostics, and OpenAPI documentation."
      />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Shield className="w-4 h-4 text-indigo-400" /> Organization &amp; Identity
          </div>
          <div className="text-xs text-slate-300 space-y-1 font-mono">
            <div>Organization: {organizationName}</div>
            <div>Signed in as: {user?.fullName} ({user?.email})</div>
            <div>RBAC Role: {user?.role}</div>
          </div>
          <a
            href="/swagger-ui.html"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-xs text-cyan-400 hover:underline pt-2"
          >
            Open Control Plane Swagger / OpenAPI 3 Docs <ExternalLink className="w-3 h-3" />
          </a>
        </Card>

        <Card className="space-y-2">
          <div className="text-sm font-semibold text-slate-100">Runtime Connectivity</div>
          <div className="text-xs font-mono space-y-1.5 text-slate-300">
            <div className="flex justify-between">
              <span>Control Plane (Spring Boot 4)</span>
              <StatusBadge status={health.data?.status || 'CHECKING'} />
            </div>
            <div className="flex justify-between">
              <span>AI Execution Plane (FastAPI + LangGraph)</span>
              <StatusBadge status={health.data?.aiEngineReachable ? 'ACTIVE' : 'OFFLINE'} />
            </div>
          </div>
        </Card>
      </div>

      <Card className="space-y-3">
        <div className="text-sm font-semibold text-slate-100">Organization RBAC Members</div>
        <div className="divide-y divide-slate-800 text-xs">
          {(members.data || []).map((m) => (
            <div key={m.userId} className="py-2.5 flex items-center justify-between">
              <div>
                <div className="font-medium text-slate-200">{m.fullName}</div>
                <div className="text-slate-400 font-mono">{m.email}</div>
              </div>
              <StatusBadge status={m.role} />
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
