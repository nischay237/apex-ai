import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Play, Save, Settings2 } from 'lucide-react';
import { api } from '@/api/client';
import { useUiStore } from '@/stores/uiStore';
import type { AgentConfig, AgentSummary, AuditEvent, WorkflowDef, WorkflowExecution } from '@/types/apex';
import {
  AgentAvatar,
  AgentStatus,
  Button,
  Card,
  EmptyState,
  ErrorState,
  FilterPanel,
  Input,
  LoadingSkeleton,
  LogViewer,
  PageHeader,
  Select,
  StatusBadge,
  Tabs,
  Textarea,
} from '@/components/ui';
import { formatRelativeTime, parseJsonSafe, useDebouncedValue } from '@/utils/formatters';

type AgentTab = 'overview' | 'instructions' | 'tools' | 'model' | 'history' | 'performance' | 'cost' | 'logs';

interface CostPayload {
  tokensByAgent?: Record<string, number>;
}

export function AgentsPage() {
  const qc = useQueryClient();
  const { setActiveRoute, pushToast } = useUiStore();

  const agents = useQuery({ queryKey: ['agents'], queryFn: () => api.get<AgentSummary[]>('/api/v1/agents') });
  const executions = useQuery({ queryKey: ['executions'], queryFn: () => api.get<WorkflowExecution[]>('/api/v1/executions') });
  const workflows = useQuery({ queryKey: ['workflows'], queryFn: () => api.get<WorkflowDef[]>('/api/v1/workflows') });
  const costs = useQuery({ queryKey: ['costs'], queryFn: () => api.get<CostPayload>('/api/v1/analytics/costs') });
  const audits = useQuery({ queryKey: ['audit-logs'], queryFn: () => api.get<AuditEvent[]>('/api/v1/audit-logs') });

  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search, 150);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedId, setSelectedId] = useState('');
  const [tab, setTab] = useState<AgentTab>('overview');

  const filtered = useMemo(() => {
    const q = debounced.trim().toLowerCase();
    return (agents.data || []).filter((a) => {
      if (statusFilter !== 'ALL' && a.agent.status.toUpperCase() !== statusFilter) return false;
      return (
        !q ||
        a.agent.name.toLowerCase().includes(q) ||
        a.agent.department.toLowerCase().includes(q) ||
        a.agent.code.toLowerCase().includes(q)
      );
    });
  }, [agents.data, debounced, statusFilter]);

  const active = filtered.find((a) => a.agent.id === selectedId) || filtered[0] || null;

  const configHistory = useQuery({
    queryKey: ['agent-configs', active?.agent.id],
    queryFn: () => api.get<AgentConfig[]>(`/api/v1/agents/${active!.agent.id}/configs`),
    enabled: Boolean(active?.agent.id),
  });

  const [modelProvider, setModelProvider] = useState('');
  const [modelName, setModelName] = useState('');
  const [maxToolCalls, setMaxToolCalls] = useState(25);
  const [maxIterations, setMaxIterations] = useState(12);
  const [systemPrompt, setSystemPrompt] = useState('');

  React.useEffect(() => {
    if (!active?.activeConfig) return;
    setModelProvider(active.activeConfig.modelProvider);
    setModelName(active.activeConfig.modelName);
    setMaxToolCalls(active.activeConfig.maxToolCalls);
    setMaxIterations(active.activeConfig.maxIterations);
    setSystemPrompt(active.activeConfig.systemPrompt);
  }, [active?.agent.id, active?.activeConfig?.id]);

  const saveConfig = useMutation({
    mutationFn: () =>
      api.post(`/api/v1/agents/${active!.agent.id}/configs`, {
        modelProvider,
        modelName,
        maxToolCalls,
        maxIterations,
        systemPrompt,
        allowedToolsJson: active?.activeConfig?.allowedToolsJson || '[]',
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['agents'] });
      void qc.invalidateQueries({ queryKey: ['agent-configs', active?.agent.id] });
      pushToast({ tone: 'success', title: 'Published new agent configuration version' });
    },
    onError: (err) => {
      pushToast({ tone: 'error', title: 'Save failed', description: err instanceof Error ? err.message : String(err) });
    },
  });

  const testAgent = useMutation({
    mutationFn: () =>
      api.post(
        '/api/v1/executions',
        {
          workflowId: workflows.data?.[0]?.id,
          userRequest: `Verification check for ${active?.agent.name}: validate authentication flow and unit tests.`,
        },
        { 'Idempotency-Key': `agent-test-${active?.agent.code}-${Date.now()}` }
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['executions'] });
      pushToast({ tone: 'success', title: `Dispatched verification run for ${active?.agent.name}` });
      setActiveRoute('executions');
    },
    onError: (err) => {
      pushToast({ tone: 'error', title: 'Test dispatch failed', description: err instanceof Error ? err.message : String(err) });
    },
  });

  if (agents.isLoading) return <LoadingSkeleton rows={4} />;
  if (agents.isError) return <ErrorState message={(agents.error as Error).message} onRetry={() => void agents.refetch()} />;

  const allowedTools = parseJsonSafe<string[]>(active?.activeConfig?.allowedToolsJson, []);
  const agentTokens = active ? Number(costs.data?.tokensByAgent?.[active.agent.code] || 0) : 0;
  const agentAuditLogs = (audits.data || []).filter(
    (ev) => active && (ev.actorId.includes(active.agent.code) || ev.resourceId === active.agent.id)
  );
  const totalExecs = executions.data?.length || 0;
  const succeededExecs = (executions.data || []).filter((e) => e.status === 'SUCCEEDED').length;

  return (
    <div className="space-y-5">
      <PageHeader
        title="AI Agents"
        subtitle="Manage specialized autonomous engineering departments, versioned prompts, model routing, and least-privilege MCP tool allowlists."
      />

      <FilterPanel search={search} onSearchChange={setSearch} searchPlaceholder="Filter agents by name, code, or department...">
        <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-40">
          <option value="ALL">All Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="IDLE">Idle</option>
          <option value="FAILED">Failed</option>
          <option value="DISABLED">Disabled</option>
        </Select>
      </FilterPanel>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left Roster */}
        <div className="xl:col-span-4 space-y-2">
          {filtered.map((item) => {
            const isSel = active?.agent.id === item.agent.id;
            return (
              <button
                key={item.agent.id}
                type="button"
                onClick={() => setSelectedId(item.agent.id)}
                className={`w-full text-left p-3.5 rounded-[10px] border transition-colors cursor-pointer ${
                  isSel
                    ? 'border-[var(--accent-primary-border)] bg-[var(--accent-primary-soft)]'
                    : 'border-[var(--border-secondary)] bg-[var(--bg-card)] hover:bg-[var(--bg-elevated)]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AgentAvatar department={item.agent.department} />
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">
                        {item.agent.name}
                      </div>
                      <div className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                        {item.agent.department} · {item.agent.code}
                      </div>
                    </div>
                  </div>
                  <AgentStatus status={item.agent.status} />
                </div>
                <div className="mt-2.5 flex items-center justify-between text-[11px] font-mono text-[var(--text-muted)]">
                  <span className="truncate">
                    {item.activeConfig ? `${item.activeConfig.modelProvider}/${item.activeConfig.modelName}` : 'Unconfigured'}
                  </span>
                  <span className="shrink-0">v{item.activeConfig?.version ?? 0}</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Right 8-Tab Agent Inspector */}
        <div className="xl:col-span-8">
          {!active ? (
            <EmptyState title="Select an agent" description="Choose an agent department from the roster to inspect configuration and execution history." />
          ) : (
            <Card padding="none">
              <div className="p-4 flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <AgentAvatar department={active.agent.department} />
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">{active.agent.name}</h2>
                      <StatusBadge status={active.agent.status} compact />
                    </div>
                    <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5">{active.agent.description}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setTab('model')}
                  >
                    <Settings2 className="w-3.5 h-3.5" /> Configure
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => testAgent.mutate()}
                    disabled={!workflows.data?.length || testAgent.isPending}
                  >
                    <Play className="w-3.5 h-3.5" /> Test
                  </Button>
                </div>
              </div>

              <div className="px-4">
                <Tabs<AgentTab>
                  value={tab}
                  onChange={setTab}
                  tabs={[
                    { id: 'overview', label: 'Overview' },
                    { id: 'instructions', label: 'Instructions' },
                    { id: 'tools', label: 'Tools & Permissions', count: allowedTools.length },
                    { id: 'model', label: 'Model Config' },
                    { id: 'history', label: 'Execution History', count: totalExecs },
                    { id: 'performance', label: 'Performance' },
                    { id: 'cost', label: 'Cost' },
                    { id: 'logs', label: 'Logs', count: agentAuditLogs.length },
                  ]}
                />
              </div>

              <div className="p-4 space-y-4">
                {tab === 'overview' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-[12px]">
                    <div className="rounded-[8px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] p-3">
                      <div className="text-[var(--text-muted)]">Framework</div>
                      <div className="font-mono text-[var(--text-primary)] mt-1">LangGraph 1.2 + Pydantic</div>
                    </div>
                    <div className="rounded-[8px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] p-3">
                      <div className="text-[var(--text-muted)]">Active Model</div>
                      <div className="font-mono text-[var(--text-primary)] mt-1 truncate">
                        {active.activeConfig?.modelName || '—'}
                      </div>
                    </div>
                    <div className="rounded-[8px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] p-3">
                      <div className="text-[var(--text-muted)]">Prompt Versions</div>
                      <div className="font-mono text-[var(--text-primary)] mt-1 tabular-nums">{active.configVersions}</div>
                    </div>
                    <div className="rounded-[8px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] p-3">
                      <div className="text-[var(--text-muted)]">Tool / Iter Cap</div>
                      <div className="font-mono text-[var(--text-primary)] mt-1 tabular-nums">
                        {active.activeConfig?.maxToolCalls ?? 0} / {active.activeConfig?.maxIterations ?? 0}
                      </div>
                    </div>
                  </div>
                )}

                {tab === 'instructions' && (
                  <div className="space-y-3">
                    <Textarea
                      rows={8}
                      value={systemPrompt}
                      onChange={(e) => setSystemPrompt(e.target.value)}
                      className="font-mono text-[12px]"
                    />
                    <div className="flex justify-end">
                      <Button size="sm" onClick={() => saveConfig.mutate()} disabled={saveConfig.isPending}>
                        <Save className="w-3.5 h-3.5" /> Publish Prompt Version
                      </Button>
                    </div>
                  </div>
                )}

                {tab === 'tools' && (
                  <div className="space-y-3">
                    <p className="text-[12px] text-[var(--text-secondary)]">
                      Unified <code className="font-mono text-[var(--text-primary)]">ToolPermissionEnforcer</code> restricts this department strictly to the allowlisted MCP tools below. Any unlisted invocation is denied and audited.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {allowedTools.length ? (
                        allowedTools.map((tool) => (
                          <span
                            key={tool}
                            className="px-2.5 py-1 rounded-[6px] border border-[var(--border-primary)] bg-[var(--bg-secondary)] font-mono text-[12px] text-[var(--text-primary)]"
                          >
                            {tool}
                          </span>
                        ))
                      ) : (
                        <span className="text-[12px] text-[var(--text-muted)]">No tools configured.</span>
                      )}
                    </div>
                  </div>
                )}

                {tab === 'model' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[12px] text-[var(--text-secondary)] mb-1">Provider</label>
                        <Input value={modelProvider} onChange={(e) => setModelProvider(e.target.value)} />
                      </div>
                      <div>
                        <label className="block text-[12px] text-[var(--text-secondary)] mb-1">Model Name</label>
                        <Input value={modelName} onChange={(e) => setModelName(e.target.value)} />
                      </div>
                      <div>
                        <label className="block text-[12px] text-[var(--text-secondary)] mb-1">Max Tool Calls</label>
                        <Input
                          type="number"
                          value={maxToolCalls}
                          onChange={(e) => setMaxToolCalls(Number(e.target.value))}
                        />
                      </div>
                      <div>
                        <label className="block text-[12px] text-[var(--text-secondary)] mb-1">Max Iterations</label>
                        <Input
                          type="number"
                          value={maxIterations}
                          onChange={(e) => setMaxIterations(Number(e.target.value))}
                        />
                      </div>
                    </div>
                    <Button size="sm" onClick={() => saveConfig.mutate()} disabled={saveConfig.isPending}>
                      <Save className="w-3.5 h-3.5" /> Save New Version
                    </Button>

                    {Boolean(configHistory.data?.length) && (
                      <div className="pt-3 border-t border-[var(--border-secondary)] space-y-2">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                          Configuration Version History
                        </div>
                        <div className="divide-y divide-[var(--border-secondary)] rounded-[8px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] text-[12px]">
                          {(configHistory.data || []).map((cfg) => (
                            <div key={cfg.id} className="px-3 py-2 flex items-center justify-between font-mono">
                              <span>
                                v{cfg.version} · {cfg.modelProvider}/{cfg.modelName}
                              </span>
                              <span className="text-[11px] text-[var(--text-muted)]">{formatRelativeTime(cfg.createdAt)}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {tab === 'history' &&
                  (!executions.data?.length ? (
                    <EmptyState title="No executions yet" description="Workflow runs invoking this agent will appear here." />
                  ) : (
                    <div className="divide-y divide-[var(--border-secondary)] rounded-[8px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] text-[12px]">
                      {executions.data.slice(0, 8).map((ex) => (
                        <div key={ex.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-[var(--text-primary)] truncate">{ex.userRequest}</div>
                            <div className="font-mono text-[11px] text-[var(--text-muted)]">{ex.currentStage}</div>
                          </div>
                          <StatusBadge status={ex.status} compact />
                        </div>
                      ))}
                    </div>
                  ))}

                {tab === 'performance' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[12px]">
                    <div className="rounded-[8px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] p-3">
                      <div className="text-[var(--text-muted)]">Measured Workflow Pass Rate</div>
                      <div className="font-mono text-[18px] font-semibold text-[var(--text-primary)] mt-1 tabular-nums">
                        {totalExecs > 0 ? `${((succeededExecs / totalExecs) * 100).toFixed(1)}%` : '—'}
                      </div>
                    </div>
                    <div className="rounded-[8px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] p-3">
                      <div className="text-[var(--text-muted)]">Timeout Guard</div>
                      <div className="font-mono text-[18px] font-semibold text-[var(--text-primary)] mt-1 tabular-nums">
                        {active.activeConfig?.timeoutSeconds ?? 120}s
                      </div>
                    </div>
                    <div className="rounded-[8px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] p-3">
                      <div className="text-[var(--text-muted)]">Temperature</div>
                      <div className="font-mono text-[18px] font-semibold text-[var(--text-primary)] mt-1 tabular-nums">
                        {active.activeConfig?.temperature ?? 0}
                      </div>
                    </div>
                  </div>
                )}

                {tab === 'cost' && (
                  <div className="rounded-[8px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] p-4 space-y-1">
                    <div className="text-[12px] text-[var(--text-muted)]">Recorded Tokens Attributed to {active.agent.code}</div>
                    <div className="text-[22px] font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                      {agentTokens.toLocaleString()} tokens
                    </div>
                    <p className="text-[12px] text-[var(--text-secondary)]">
                      Sourced strictly from persisted token_usage ledger rows in PostgreSQL.
                    </p>
                  </div>
                )}

                {tab === 'logs' &&
                  (!agentAuditLogs.length ? (
                    <EmptyState title="No audit logs for this agent yet" description="Tool invocations and configuration changes will stream here." />
                  ) : (
                    <LogViewer
                      title={`${active.agent.code} audit stream`}
                      content={agentAuditLogs
                        .map((ev) => `[${ev.createdAt}] ${ev.action} (${ev.outcome}) ${ev.metadataRedactedJson}`)
                        .join('\n')}
                    />
                  ))}
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
