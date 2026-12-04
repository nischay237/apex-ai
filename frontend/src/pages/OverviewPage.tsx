import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowRight, GitBranch, Plus, ShieldCheck } from 'lucide-react';
import { api } from '@/api/client';
import { useUiStore } from '@/stores/uiStore';
import type {
  AgentSummary,
  ApprovalRecord,
  DeploymentRecord,
  HealthSnapshot,
  IncidentRecord,
  OverviewMetrics,
  WorkflowExecution,
} from '@/types/apex';
import {
  AgentAvatar,
  AgentStatus,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  MetricCard,
  PageHeader,
  StatusBadge,
} from '@/components/ui';
import { computeExecutionDurationMs, formatCurrency, formatDurationMs, formatRelativeTime } from '@/utils/formatters';

interface CostAnalyticsData {
  totalSpentUsd?: number;
  tokensByAgent?: Record<string, number>;
}

export function OverviewPage() {
  const { setActiveRoute, selectedProjectId } = useUiStore();

  const overview = useQuery({
    queryKey: ['overview'],
    queryFn: () => api.get<OverviewMetrics>('/api/v1/analytics/overview'),
    refetchInterval: 8000,
  });
  const executions = useQuery({
    queryKey: ['executions'],
    queryFn: () => api.get<WorkflowExecution[]>('/api/v1/executions'),
    refetchInterval: 8000,
  });
  const agents = useQuery({
    queryKey: ['agents'],
    queryFn: () => api.get<AgentSummary[]>('/api/v1/agents'),
  });
  const approvals = useQuery({
    queryKey: ['approvals'],
    queryFn: () => api.get<ApprovalRecord[]>('/api/v1/approvals'),
    refetchInterval: 6000,
  });
  const health = useQuery({
    queryKey: ['system-health'],
    queryFn: () => api.get<HealthSnapshot>('/api/v1/health'),
    refetchInterval: 10000,
  });
  const deployments = useQuery({
    queryKey: ['deployments'],
    queryFn: () => api.get<DeploymentRecord[]>('/api/v1/deployments'),
  });
  const incidents = useQuery({
    queryKey: ['incidents'],
    queryFn: () => api.get<IncidentRecord[]>('/api/v1/incidents'),
  });
  const costs = useQuery({
    queryKey: ['costs'],
    queryFn: () => api.get<CostAnalyticsData>('/api/v1/analytics/costs'),
  });

  if (overview.isLoading) return <LoadingSkeleton rows={5} />;
  if (overview.isError) {
    return <ErrorState message={(overview.error as Error).message} onRetry={() => void overview.refetch()} />;
  }

  const m = overview.data!;
  const execList = (executions.data || []).filter(
    (e) => !selectedProjectId || e.projectId === selectedProjectId
  );
  const pendingApprovals = (approvals.data || []).filter((a) => a.status === 'PENDING');
  const recentDeployments = (deployments.data || [])
    .filter((d) => !selectedProjectId || d.projectId === selectedProjectId)
    .slice(0, 5);
  const recentIncidents = (incidents.data || [])
    .filter((i) => !selectedProjectId || i.projectId === selectedProjectId)
    .slice(0, 5);

  const costSeries = Object.entries(costs.data?.tokensByAgent || {}).map(([agent, tokens]) => ({
    agent,
    tokens: Number(tokens),
  }));

  const successRate =
    m.totalExecutions > 0 ? `${((m.succeededExecutions / m.totalExecutions) * 100).toFixed(0)}% pass rate` : 'No completed runs';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Overview"
        subtitle="Monitor engineering workflows, agent activity and system reliability."
        action={
          <>
            <Button variant="secondary" onClick={() => setActiveRoute('repositories')}>
              <GitBranch className="w-3.5 h-3.5" />
              Connect Repository
            </Button>
            <Button onClick={() => setActiveRoute('workflows')}>
              <Plus className="w-3.5 h-3.5" />
              New Workflow
            </Button>
          </>
        }
      />

      {/* EXACTLY FOUR PRIMARY KPI CARDS */}
      <section aria-label="Key platform metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <MetricCard
          label="Active Executions"
          value={m.runningExecutions ?? 0}
          sublabel={`${m.awaitingApprovalCount ?? 0} waiting for approval · ${m.totalExecutions ?? 0} total`}
          tone={(m.runningExecutions ?? 0) > 0 ? 'info' : 'neutral'}
          onClick={() => setActiveRoute('executions')}
        />
        <MetricCard
          label="Successful Runs"
          value={m.succeededExecutions ?? 0}
          sublabel={successRate}
          tone="success"
          onClick={() => setActiveRoute('executions')}
        />
        <MetricCard
          label="Failed Executions"
          value={m.failedExecutions ?? 0}
          sublabel={`${m.blockingSecurityFindings ?? 0} security · ${m.openIncidents ?? 0} open incidents`}
          tone={(m.failedExecutions ?? 0) > 0 ? 'error' : 'neutral'}
          onClick={() => setActiveRoute('executions')}
        />
        <MetricCard
          label="Total AI Cost"
          value={formatCurrency(m.totalSpentUsd, 4)}
          sublabel={`${(m.totalTokensUsed ?? 0).toLocaleString()} tokens recorded`}
          tone="accent"
          onClick={() => setActiveRoute('costs')}
        />
      </section>

      {/* MAIN TWO-COLUMN OPERATIONAL LAYOUT */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* LEFT: Workflow Execution Activity & Recent Engineering Tasks */}
        <Card className="xl:col-span-8 flex flex-col" padding="none">
          <div className="px-4 py-3.5 border-b border-[var(--border-secondary)] flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                Workflow Execution Activity
              </h2>
              <p className="text-[12px] text-[var(--text-muted)]">
                Persisted engineering tasks and live stage state
              </p>
            </div>
            <Button variant="ghost" size="xs" onClick={() => setActiveRoute('executions')}>
              View all <ArrowRight className="w-3 h-3" />
            </Button>
          </div>

          {!execList.length ? (
            <div className="p-4">
              <EmptyState
                title="No workflow executions yet"
                description="Launch an autonomous workflow from Execution Monitor to inspect live stages, tool calls, and test results."
                action={
                  <Button size="sm" onClick={() => setActiveRoute('executions')}>
                    Open Execution Monitor
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-secondary)] bg-[var(--bg-secondary)] text-[11px] font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">
                    <th className="py-2 px-4">Task</th>
                    <th className="py-2 px-3">Stage</th>
                    <th className="py-2 px-3">Status</th>
                    <th className="py-2 px-3 text-right">Duration</th>
                    <th className="py-2 px-4 text-right">Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-secondary)] text-[12.5px]">
                  {execList.slice(0, 8).map((ex) => (
                    <tr
                      key={ex.id}
                      onClick={() => setActiveRoute('executions')}
                      className="hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
                    >
                      <td className="py-2.5 px-4 max-w-[300px]">
                        <div className="font-medium text-[var(--text-primary)] truncate">{ex.userRequest}</div>
                        <div className="text-[11px] font-mono text-[var(--text-muted)]">
                          {ex.id.slice(0, 8)} · {formatRelativeTime(ex.createdAt)}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11.5px] text-[var(--text-secondary)] whitespace-nowrap">
                        {ex.currentStage}
                      </td>
                      <td className="py-2.5 px-3">
                        <StatusBadge status={ex.status} compact />
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-[11.5px] text-[var(--text-secondary)] tabular-nums whitespace-nowrap">
                        {formatDurationMs(computeExecutionDurationMs(ex.startedAt || ex.createdAt, ex.completedAt))}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-[11.5px] text-[var(--text-primary)] tabular-nums whitespace-nowrap">
                        {formatCurrency(ex.spentUsd, 4)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {/* RIGHT: Agent Status, Pending Approvals, System Health */}
        <div className="xl:col-span-4 space-y-4">
          {/* Pending Approvals */}
          <Card padding="none">
            <div className="px-4 py-3 border-b border-[var(--border-secondary)] flex items-center justify-between">
              <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">Pending Approvals</span>
              <Button variant="ghost" size="xs" onClick={() => setActiveRoute('approvals')}>
                Inbox ({pendingApprovals.length})
              </Button>
            </div>
            {!pendingApprovals.length ? (
              <div className="px-4 py-5 text-[12px] text-[var(--text-muted)] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[var(--semantic-success)] shrink-0" />
                <span>No gates awaiting human authorization.</span>
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-secondary)]">
                {pendingApprovals.slice(0, 3).map((ap) => (
                  <button
                    key={ap.id}
                    type="button"
                    onClick={() => setActiveRoute('approvals')}
                    className="w-full text-left px-4 py-2.5 hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono text-[var(--semantic-warning)]">{ap.actionType}</span>
                      <StatusBadge status={ap.riskLevel} compact />
                    </div>
                    <p className="text-[12px] text-[var(--text-primary)] truncate mt-1">{ap.summary}</p>
                  </button>
                ))}
              </div>
            )}
          </Card>

          {/* Agent Status */}
          <Card padding="none">
            <div className="px-4 py-3 border-b border-[var(--border-secondary)] flex items-center justify-between">
              <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">Agent Status</span>
              <Button variant="ghost" size="xs" onClick={() => setActiveRoute('agents')}>
                Manage
              </Button>
            </div>
            <div className="divide-y divide-[var(--border-secondary)] max-h-[210px] overflow-y-auto">
              {(agents.data || []).slice(0, 6).map((a) => (
                <button
                  key={a.agent.id}
                  type="button"
                  onClick={() => setActiveRoute('agents')}
                  className="w-full text-left px-4 py-2 hover:bg-[var(--bg-elevated)] flex items-center justify-between gap-2 cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AgentAvatar department={a.agent.department} size="sm" />
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium text-[var(--text-primary)] truncate">
                        {a.agent.name}
                      </div>
                      <div className="text-[10.5px] font-mono text-[var(--text-muted)] truncate">
                        {a.activeConfig ? `${a.activeConfig.modelProvider}/${a.activeConfig.modelName}` : a.agent.code}
                      </div>
                    </div>
                  </div>
                  <AgentStatus status={a.agent.status} />
                </button>
              ))}
            </div>
          </Card>

          {/* System Health */}
          <Card padding="sm" className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">System Health</span>
              <Button variant="ghost" size="xs" onClick={() => setActiveRoute('observability')}>
                Details
              </Button>
            </div>
            <div className="space-y-2 text-[12px]">
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-secondary)]">PostgreSQL Database</span>
                <StatusBadge status={health.data?.database || 'CHECKING'} compact />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-secondary)]">AI Execution Plane</span>
                <StatusBadge status={health.data?.aiEngineReachable ? 'CONNECTED' : 'OFFLINE'} compact />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-secondary)]">Circuit Breaker</span>
                <StatusBadge status={health.data?.resilience?.circuitBreakerState || 'CLOSED'} compact />
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* BOTTOM SECTION: Recent Deployments, Recent Incidents, Cost Usage Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Card padding="none">
          <div className="px-4 py-3 border-b border-[var(--border-secondary)] flex items-center justify-between">
            <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">Recent Deployments</h3>
            <Button variant="ghost" size="xs" onClick={() => setActiveRoute('deployments')}>
              All
            </Button>
          </div>
          {!recentDeployments.length ? (
            <div className="p-4 text-[12px] text-[var(--text-muted)]">No staging or production deployments recorded.</div>
          ) : (
            <div className="divide-y divide-[var(--border-secondary)]">
              {recentDeployments.map((d) => (
                <div key={d.id} className="px-4 py-2.5 flex items-center justify-between gap-2 text-[12px]">
                  <div className="min-w-0">
                    <div className="font-mono text-[var(--text-primary)] truncate">{d.imageTag}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {d.environment} · {formatRelativeTime(d.createdAt)}
                    </div>
                  </div>
                  <StatusBadge status={d.status} compact />
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card padding="none">
          <div className="px-4 py-3 border-b border-[var(--border-secondary)] flex items-center justify-between">
            <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">Recent Incidents</h3>
            <Button variant="ghost" size="xs" onClick={() => setActiveRoute('incidents')}>
              All
            </Button>
          </div>
          {!recentIncidents.length ? (
            <div className="p-4 text-[12px] text-[var(--text-muted)]">Zero incidents reported across monitored environments.</div>
          ) : (
            <div className="divide-y divide-[var(--border-secondary)]">
              {recentIncidents.map((inc) => (
                <div key={inc.id} className="px-4 py-2.5 flex items-center justify-between gap-2 text-[12px]">
                  <div className="min-w-0">
                    <div className="font-medium text-[var(--text-primary)] truncate">{inc.title}</div>
                    <div className="text-[11px] font-mono text-[var(--text-muted)]">
                      {inc.severity} · {formatRelativeTime(inc.detectedAt)}
                    </div>
                  </div>
                  <StatusBadge status={inc.status} compact />
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card padding="none" className="flex flex-col">
          <div className="px-4 py-3 border-b border-[var(--border-secondary)] flex items-center justify-between">
            <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">Token Usage by Agent</h3>
            <Button variant="ghost" size="xs" onClick={() => setActiveRoute('costs')}>
              Analytics
            </Button>
          </div>
          <div className="p-4 flex-1 min-h-[190px]">
            {!costSeries.length ? (
              <div className="h-full flex items-center justify-center text-[12px] text-[var(--text-muted)] text-center">
                Execute a workflow to populate real token burn metrics.
              </div>
            ) : (
              <div className="h-[180px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={costSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-secondary)" />
                    <XAxis dataKey="agent" stroke="var(--text-muted)" fontSize={11} />
                    <YAxis stroke="var(--text-muted)" fontSize={11} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-elevated)',
                        border: '1px solid var(--border-primary)',
                        borderRadius: 8,
                        fontSize: 12,
                        color: 'var(--text-primary)',
                      }}
                    />
                    <Bar dataKey="tokens" fill="#7C8CFF" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
