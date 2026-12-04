import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Ban, Play, Radio } from 'lucide-react';
import { api, subscribeExecutionStream } from '@/api/client';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';
import type { Repository, WorkflowDef, WorkflowExecution } from '@/types/apex';
import { canTriggerExecution } from '@/utils/rbac';
import {
  Button,
  Card,
  ConfirmationDialog,
  DataTable,
  EmptyState,
  ErrorState,
  ExecutionTimeline,
  FilterPanel,
  LoadingSkeleton,
  LogViewer,
  Modal,
  PageHeader,
  Select,
  StatusBadge,
  Textarea,
  type ColumnDef,
  type TimelineStageItem,
} from '@/components/ui';
import {
  computeExecutionDurationMs,
  formatCurrency,
  formatDurationMs,
  formatRelativeTime,
  useDebouncedValue,
} from '@/utils/formatters';

const CANONICAL_STAGES = [
  'REQUIREMENT_ANALYSIS',
  'ORCHESTRATOR_PLANNING',
  'REPOSITORY_ANALYSIS',
  'IMPLEMENTATION_PLAN',
  'CODE_GENERATION',
  'UNIT_AND_INTEGRATION_TESTS',
  'SECURITY_SCANNING',
  'QUALITY_EVALUATION',
  'HUMAN_APPROVAL',
  'GITHUB_PULL_REQUEST',
  'STAGING_DEPLOYMENT',
  'HEALTH_MONITORING',
  'INCIDENT_DETECTION_AND_RECOVERY',
  'COMPLETED',
];

interface ExecutionDetailPayload {
  execution: WorkflowExecution;
  tasks?: Array<{ id: string; title: string; status?: string; agentCode?: string; latencyMs?: number }>;
  messages?: Array<{ id: string; senderAgentCode?: string; content: string; createdAt?: string }>;
  toolCalls?: Array<{ id: string; toolName: string; status: string; durationMs?: number }>;
}

const launchExecutionSchema = z.object({
  userRequest: z.string().trim().min(10, 'Provide at least 10 characters describing the engineering task').max(4000),
});

export function ExecutionMonitorPage() {
  const qc = useQueryClient();
  const { user } = useAuthStore();
  const { selectedProjectId, pushToast } = useUiStore();
  const allowExecute = canTriggerExecution(user?.role);

  const workflows = useQuery({ queryKey: ['workflows'], queryFn: () => api.get<WorkflowDef[]>('/api/v1/workflows') });
  const repos = useQuery({ queryKey: ['repositories'], queryFn: () => api.get<Repository[]>('/api/v1/repositories') });
  const executions = useQuery({
    queryKey: ['executions'],
    queryFn: () => api.get<WorkflowExecution[]>('/api/v1/executions'),
    refetchInterval: 8000,
  });

  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search, 160);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedId, setSelectedId] = useState('');
  const [sseStatus, setSseStatus] = useState<'idle' | 'connecting' | 'connected' | 'reconnecting' | 'closed'>('idle');
  const [launchOpen, setLaunchOpen] = useState(false);
  const [cancelConfirm, setCancelConfirm] = useState<WorkflowExecution | null>(null);
  const [prompt, setPrompt] = useState('Fix the authentication bug in this GitHub repository.');
  const [promptError, setPromptError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = debounced.trim().toLowerCase();
    return (executions.data || []).filter((e) => {
      if (selectedProjectId && e.projectId !== selectedProjectId) return false;
      if (statusFilter !== 'ALL' && e.status.toUpperCase() !== statusFilter) return false;
      return !q || e.userRequest.toLowerCase().includes(q) || e.currentStage.toLowerCase().includes(q) || e.id.includes(q);
    });
  }, [executions.data, selectedProjectId, statusFilter, debounced]);

  const active = filtered.find((e) => e.id === selectedId) || filtered[0] || null;
  const activeId = active?.id || '';

  useEffect(() => {
    if (!activeId) {
      setSseStatus('idle');
      return;
    }
    return subscribeExecutionStream(
      activeId,
      () => {
        void qc.invalidateQueries({ queryKey: ['executions'] });
        void qc.invalidateQueries({ queryKey: ['execution-detail', activeId] });
      },
      (st) => setSseStatus(st)
    );
  }, [activeId, qc]);

  const detail = useQuery({
    queryKey: ['execution-detail', activeId],
    queryFn: () => api.get<ExecutionDetailPayload>(`/api/v1/executions/${activeId}`),
    enabled: Boolean(activeId),
    refetchInterval: 8000,
  });

  const launchMutation = useMutation({
    mutationFn: () =>
      api.post<WorkflowExecution>(
        '/api/v1/executions',
        {
          workflowId: workflows.data?.[0]?.id,
          repositoryId: repos.data?.[0]?.id || null,
          userRequest: prompt.trim(),
        },
        { 'Idempotency-Key': `exec-ui-${Date.now()}` }
      ),
    onSuccess: (created) => {
      void qc.invalidateQueries({ queryKey: ['executions'] });
      void qc.invalidateQueries({ queryKey: ['overview'] });
      setSelectedId(created.id);
      setLaunchOpen(false);
      pushToast({ tone: 'success', title: 'Workflow execution started', description: `Execution ${created.id.slice(0, 8)}` });
    },
    onError: (err) => {
      pushToast({ tone: 'error', title: 'Failed to launch execution', description: err instanceof Error ? err.message : String(err) });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => api.post(`/api/v1/executions/${id}/cancel`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['executions'] });
      setCancelConfirm(null);
      pushToast({ tone: 'info', title: 'Cancellation requested' });
    },
  });

  const columns: ColumnDef<WorkflowExecution>[] = [
    {
      key: 'id',
      header: 'Execution',
      render: (e) => (
        <div className="max-w-[280px]">
          <div className="font-medium text-[var(--text-primary)] truncate">{e.userRequest}</div>
          <div className="text-[11px] font-mono text-[var(--text-muted)]">{e.id.slice(0, 8)} · {formatRelativeTime(e.createdAt)}</div>
        </div>
      ),
    },
    {
      key: 'stage',
      header: 'Current Step',
      sortable: true,
      sortValue: (e) => e.currentStage,
      render: (e) => <span className="font-mono text-[11.5px] text-[var(--text-secondary)]">{e.currentStage}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      sortValue: (e) => e.status,
      render: (e) => <StatusBadge status={e.status} compact />,
    },
    {
      key: 'duration',
      header: 'Duration',
      align: 'right',
      render: (e) => (
        <span className="font-mono text-[12px] tabular-nums text-[var(--text-secondary)]">
          {formatDurationMs(computeExecutionDurationMs(e.startedAt || e.createdAt, e.completedAt))}
        </span>
      ),
    },
    {
      key: 'tokens',
      header: 'Tokens',
      align: 'right',
      sortable: true,
      sortValue: (e) => e.tokensUsed,
      render: (e) => <span className="font-mono text-[12px] tabular-nums">{e.tokensUsed.toLocaleString()}</span>,
    },
    {
      key: 'cost',
      header: 'Cost',
      align: 'right',
      sortable: true,
      sortValue: (e) => Number(e.spentUsd || 0),
      render: (e) => <span className="font-mono text-[12px] tabular-nums">{formatCurrency(e.spentUsd, 4)}</span>,
    },
  ];

  const timelineStages: TimelineStageItem[] = useMemo(() => {
    if (!active) return [];
    const curIdx = CANONICAL_STAGES.indexOf(active.currentStage);
    return CANONICAL_STAGES.map((stage, idx) => {
      let status: TimelineStageItem['status'] = 'pending';
      if (active.status === 'SUCCEEDED' || (curIdx >= 0 && idx < curIdx)) status = 'done';
      else if (idx === curIdx) {
        status =
          active.status === 'FAILED'
            ? 'failed'
            : active.status === 'AWAITING_APPROVAL'
            ? 'waiting'
            : 'active';
      }
      return {
        key: stage,
        label: stage.replace(/_/g, ' '),
        status,
      };
    });
  }, [active]);

  if (executions.isLoading) return <LoadingSkeleton rows={4} />;
  if (executions.isError) return <ErrorState message={(executions.error as Error).message} onRetry={() => void executions.refetch()} />;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Executions"
        subtitle="Track live workflow state via authenticated SSE, inspect agent handoffs, tool calls, token budgets, and failure diagnostics."
        action={
          allowExecute ? (
            <Button onClick={() => setLaunchOpen(true)} disabled={!workflows.data?.length}>
              <Play className="w-3.5 h-3.5" /> New Execution
            </Button>
          ) : undefined
        }
      />

      <FilterPanel search={search} onSearchChange={setSearch} searchPlaceholder="Search by execution ID, prompt, or stage...">
        <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-44">
          <option value="ALL">All Statuses</option>
          <option value="RUNNING">Running</option>
          <option value="AWAITING_APPROVAL">Waiting for approval</option>
          <option value="SUCCEEDED">Completed</option>
          <option value="FAILED">Failed</option>
          <option value="CANCELLED">Cancelled</option>
        </Select>
      </FilterPanel>

      <DataTable
        data={filtered}
        columns={columns}
        rowKey={(e) => e.id}
        selectedKey={active?.id}
        onRowClick={(e) => setSelectedId(e.id)}
        pageSize={6}
        empty={
          <EmptyState
            title="No workflow executions recorded"
            description="Submit an engineering task to launch the stateful 14-stage pipeline with real backend telemetry."
            action={
              <Button size="sm" onClick={() => setLaunchOpen(true)}>
                <Play className="w-3.5 h-3.5" /> Start Execution
              </Button>
            }
          />
        }
      />

      {/* 3-PANE EXECUTION DETAIL INSPECTOR */}
      {active && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          {/* LEFT: Workflow Timeline & Handoffs */}
          <Card className="xl:col-span-3 space-y-3" padding="md">
            <div className="flex items-center justify-between">
              <h2 className="text-[13.5px] font-semibold text-[var(--text-primary)]">Workflow Timeline</h2>
              <span className="inline-flex items-center gap-1 text-[10.5px] font-mono text-[var(--text-muted)]">
                <Radio className={`w-3 h-3 ${sseStatus === 'connected' ? 'text-[var(--semantic-success)]' : 'text-[var(--text-muted)]'}`} />
                {sseStatus.toUpperCase()}
              </span>
            </div>
            <ExecutionTimeline stages={timelineStages} selectedKey={active.currentStage} />
          </Card>

          {/* CENTER: Execution Input, Tasks & MCP Tool Calls */}
          <Card className="xl:col-span-6 space-y-4" padding="md">
            <div className="space-y-1">
              <div className="text-[11px] font-mono text-[var(--text-muted)]">REQUEST PAYLOAD</div>
              <p className="text-[13.5px] font-medium text-[var(--text-primary)]">{active.userRequest}</p>
            </div>

            {active.errorMessage && (
              <LogViewer title="Execution error" content={active.errorMessage} maxHeight="max-h-40" />
            )}

            <div className="space-y-2">
              <div className="text-[12px] font-semibold text-[var(--text-primary)]">
                Agent Tasks ({detail.data?.tasks?.length || 0})
              </div>
              {!detail.data?.tasks?.length ? (
                <div className="text-[12px] text-[var(--text-muted)] py-3">No tasks persisted for this execution yet.</div>
              ) : (
                <div className="divide-y divide-[var(--border-secondary)] rounded-[8px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] text-[12px]">
                  {detail.data.tasks.map((t) => (
                    <div key={t.id} className="px-3 py-2 flex items-center justify-between gap-2">
                      <span className="text-[var(--text-primary)] truncate">{t.title}</span>
                      <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
                        {formatDurationMs(t.latencyMs)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="text-[12px] font-semibold text-[var(--text-primary)]">
                MCP Tool Calls ({detail.data?.toolCalls?.length || 0})
              </div>
              {!detail.data?.toolCalls?.length ? (
                <div className="text-[12px] text-[var(--text-muted)] py-3">No tool invocations recorded yet.</div>
              ) : (
                <div className="divide-y divide-[var(--border-secondary)] rounded-[8px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] text-[12px]">
                  {detail.data.toolCalls.map((tc) => (
                    <div key={tc.id} className="px-3 py-2 flex items-center justify-between gap-2">
                      <span className="font-mono text-[var(--accent-primary)] truncate">{tc.toolName}</span>
                      <StatusBadge status={tc.status} compact />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>

          {/* RIGHT: Metadata, Budgets & Controls */}
          <Card className="xl:col-span-3 space-y-4" padding="md">
            <div className="flex items-center justify-between">
              <h2 className="text-[13.5px] font-semibold text-[var(--text-primary)]">Execution Metadata</h2>
              <StatusBadge status={active.status} compact />
            </div>

            <dl className="space-y-2 text-[12px]">
              {[
                ['Execution ID', active.id.slice(0, 12)],
                ['Thread ID', active.langgraphThreadId.slice(0, 16)],
                ['Trace ID', (active.traceId || '—').slice(0, 16)],
                ['Retries', String(active.retryCount)],
                ['Tokens', `${active.tokensUsed.toLocaleString()} / ${active.tokenBudget.toLocaleString()}`],
                ['Cost', `${formatCurrency(active.spentUsd, 4)} / ${formatCurrency(active.budgetUsd, 2)}`],
                ['Duration', formatDurationMs(computeExecutionDurationMs(active.startedAt || active.createdAt, active.completedAt))],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-2 py-1 border-b border-[var(--border-secondary)]/60">
                  <dt className="text-[var(--text-muted)]">{k}</dt>
                  <dd className="font-mono text-[var(--text-primary)] tabular-nums truncate">{v}</dd>
                </div>
              ))}
            </dl>

            {allowExecute && (active.status === 'RUNNING' || active.status === 'AWAITING_APPROVAL') && (
              <Button variant="danger" size="sm" className="w-full" onClick={() => setCancelConfirm(active)}>
                <Ban className="w-3.5 h-3.5" /> Cancel Execution
              </Button>
            )}
          </Card>
        </div>
      )}

      <Modal
        open={launchOpen}
        onClose={() => {
          setLaunchOpen(false);
          setPromptError(null);
        }}
        title="Launch Autonomous Workflow"
        description="Starts an idempotent execution backed by durable checkpoints and hard token/USD ceilings."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setLaunchOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => {
                const parsed = launchExecutionSchema.safeParse({ userRequest: prompt });
                if (!parsed.success) {
                  setPromptError(parsed.error.issues[0]?.message || 'Invalid specification');
                  return;
                }
                setPromptError(null);
                launchMutation.mutate();
              }}
              disabled={launchMutation.isPending}
            >
              <Play className="w-3.5 h-3.5" /> {launchMutation.isPending ? 'Starting...' : 'Start Execution'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <label className="block text-[12px] font-medium text-[var(--text-secondary)]">Engineering Specification</label>
          <Textarea rows={4} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
          {promptError && <p className="text-[11px] text-[var(--semantic-error)]">{promptError}</p>}
        </div>
      </Modal>

      <ConfirmationDialog
        open={Boolean(cancelConfirm)}
        onClose={() => setCancelConfirm(null)}
        onConfirm={() => cancelConfirm && cancelMutation.mutate(cancelConfirm.id)}
        title="Cancel active execution?"
        description="Signals the AI Execution Plane to halt at the next safe checkpoint boundary."
        confirmLabel="Cancel Execution"
        loading={cancelMutation.isPending}
      />
    </div>
  );
}
