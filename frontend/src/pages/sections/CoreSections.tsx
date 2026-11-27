import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Play, Plus, RefreshCw, Search, Save, Ban } from 'lucide-react';
import { api, subscribeExecutionStream } from '@/api/client';
import type {
  AgentSummary,
  OverviewMetrics,
  Project,
  Repository,
  WorkflowDef,
  WorkflowExecution,
} from '@/types/apex';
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
import { WorkflowCanvas } from '@/components/WorkflowCanvas';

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

const FLAGSHIP_PROMPT =
  'Build an employee management REST API using Spring Boot, PostgreSQL and JWT authentication.';

/* 1. OVERVIEW */
export function OverviewSection({ onNavigate }: { onNavigate: (tab: string) => void }) {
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

  if (overview.isLoading) return <LoadingState />;
  if (overview.isError) return <ErrorState message={(overview.error as Error).message} />;
  const m = overview.data!;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Platform Overview"
        subtitle="Real-time operational telemetry across all autonomous engineering workflows — backed strictly by persisted database records."
        action={
          <Button onClick={() => onNavigate('executions')}>
            <Play className="w-3.5 h-3.5" /> Launch Workflow
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard label="Total Executions" value={m.totalExecutions} sublabel={`${m.runningExecutions} running · ${m.succeededExecutions} succeeded`} accent="indigo" />
        <MetricCard label="Pending Approvals" value={m.awaitingApprovalCount} sublabel="Human-in-the-loop gates" accent="amber" />
        <MetricCard label="Avg Evaluation Score" value={m.averageEvaluationScore ? `${(m.averageEvaluationScore * 100).toFixed(1)}%` : '—'} sublabel="Deterministic + DeepEval" accent="emerald" />
        <MetricCard label="Total Spend (USD)" value={`$${Number(m.totalSpentUsd || 0).toFixed(4)}`} sublabel={`${m.totalTokensUsed.toLocaleString()} tokens consumed`} accent="cyan" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <MetricCard label="Projects & Repos" value={`${m.totalProjects} / ${m.connectedRepositories}`} sublabel="Active tenant workspaces" accent="indigo" />
        <MetricCard label="Blocking Security Findings" value={m.blockingSecurityFindings} sublabel="SAST · Gitleaks · CVE · Prompt Guard" accent="rose" />
        <MetricCard label="Open SRE Incidents" value={m.openIncidents} sublabel="Correlated health anomalies" accent="amber" />
      </div>

      <Card>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold text-[#0F172A]">Recent Workflow Executions</h2>
          <Button variant="secondary" size="sm" onClick={() => onNavigate('executions')}>
            Open Monitor
          </Button>
        </div>
        {executions.isLoading ? (
          <LoadingState />
        ) : !executions.data?.length ? (
          <EmptyState
            title="No workflow executions recorded yet"
            description="Open Execution Monitor to launch the flagship Employee Management REST API workflow or any custom engineering task."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2 pr-4 font-semibold">Request</th>
                  <th className="py-2 pr-4 font-semibold">Stage</th>
                  <th className="py-2 pr-4 font-semibold">Status</th>
                  <th className="py-2 pr-4 font-semibold">Tokens</th>
                  <th className="py-2 font-semibold">Spend</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {executions.data.slice(0, 8).map((ex) => (
                  <tr key={ex.id} className="hover:bg-[#F7F8FA]">
                    <td className="py-2.5 pr-4 max-w-md truncate text-[#0F172A] font-medium">{ex.userRequest}</td>
                    <td className="py-2.5 pr-4 font-mono text-slate-600">{ex.currentStage}</td>
                    <td className="py-2.5 pr-4"><StatusBadge status={ex.status} /></td>
                    <td className="py-2.5 pr-4 font-mono text-slate-600">{ex.tokensUsed.toLocaleString()}</td>
                    <td className="py-2.5 font-mono text-slate-600">${Number(ex.spentUsd || 0).toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

/* 2. AGENT MANAGEMENT */
export function AgentManagementSection() {
  const qc = useQueryClient();
  const agents = useQuery({
    queryKey: ['agents'],
    queryFn: () => api.get<AgentSummary[]>('/api/v1/agents'),
  });
  const [editingAgent, setEditingAgent] = useState<AgentSummary | null>(null);
  const [modelProvider, setModelProvider] = useState('openai');
  const [modelName, setModelName] = useState('gpt-4.1');
  const [maxToolCalls, setMaxToolCalls] = useState(25);
  const [systemPrompt, setSystemPrompt] = useState('');

  const saveConfig = useMutation({
    mutationFn: (agentId: string) =>
      api.post(`/api/v1/agents/${agentId}/configs`, {
        modelProvider,
        modelName,
        maxToolCalls,
        systemPrompt,
        allowedToolsJson: editingAgent?.activeConfig?.allowedToolsJson || '[]',
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['agents'] });
      setEditingAgent(null);
    },
  });

  if (agents.isLoading) return <LoadingState />;
  if (agents.isError) return <ErrorState message={(agents.error as Error).message} />;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Agent Management"
        subtitle="9 specialized autonomous engineering departments with versioned prompts, model routing, reliability caps, and least-privilege MCP tool allowlists."
      />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {agents.data?.map((item) => (
          <Card key={item.agent.id} className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] font-semibold uppercase px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                    {item.agent.department}
                  </span>
                  <StatusBadge status={item.agent.status} />
                </div>
                <h3 className="text-base font-semibold text-[#0F172A] mt-1.5">{item.agent.name}</h3>
                <p className="text-xs text-slate-600 mt-0.5">{item.agent.description}</p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setEditingAgent(item);
                  setModelProvider(item.activeConfig?.modelProvider || 'openai');
                  setModelName(item.activeConfig?.modelName || 'gpt-4.1');
                  setMaxToolCalls(item.activeConfig?.maxToolCalls || 25);
                  setSystemPrompt(item.activeConfig?.systemPrompt || '');
                }}
              >
                New Version
              </Button>
            </div>
            {item.activeConfig && (
              <div className="grid grid-cols-3 gap-2 text-xs bg-[#F7F8FA] rounded-xl p-3 border border-slate-200/80 font-mono">
                <div>
                  <span className="text-slate-500 block text-[10px]">Model</span>
                  <span className="text-[#0F172A] font-medium">{item.activeConfig.modelProvider}/{item.activeConfig.modelName}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Prompt Version</span>
                  <span className="text-[#0F172A] font-medium">v{item.activeConfig.version} ({item.configVersions} total)</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Tool / Iter Cap</span>
                  <span className="text-[#0F172A] font-medium">{item.activeConfig.maxToolCalls} / {item.activeConfig.maxIterations}</span>
                </div>
              </div>
            )}
            <div className="text-[11px] font-mono text-slate-500 truncate">
              Allowed MCP Tools: <span className="text-emerald-800 font-medium">{item.activeConfig?.allowedToolsJson}</span>
            </div>
          </Card>
        ))}
      </div>

      {editingAgent && (
        <Card className="border-indigo-300 space-y-3">
          <h3 className="text-sm font-semibold text-[#0F172A]">
            Publish New Config Version — {editingAgent.agent.name}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              value={modelProvider}
              onChange={(e) => setModelProvider(e.target.value)}
              placeholder="Provider (openai/google/anthropic)"
              className="rounded-lg bg-[#F7F8FA] border border-slate-200 px-3 py-2 text-xs text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
            />
            <input
              value={modelName}
              onChange={(e) => setModelName(e.target.value)}
              placeholder="Model Name"
              className="rounded-lg bg-[#F7F8FA] border border-slate-200 px-3 py-2 text-xs text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
            />
            <input
              type="number"
              value={maxToolCalls}
              onChange={(e) => setMaxToolCalls(Number(e.target.value))}
              placeholder="Max Tool Calls"
              className="rounded-lg bg-[#F7F8FA] border border-slate-200 px-3 py-2 text-xs text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
            />
          </div>
          <textarea
            rows={4}
            value={systemPrompt}
            onChange={(e) => setSystemPrompt(e.target.value)}
            className="w-full rounded-lg bg-[#F7F8FA] border border-slate-200 p-3 text-xs font-mono text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
          />
          <div className="flex gap-2">
            <Button onClick={() => saveConfig.mutate(editingAgent.agent.id)} disabled={saveConfig.isPending}>
              <Save className="w-3.5 h-3.5" /> Save Version
            </Button>
            <Button variant="secondary" onClick={() => setEditingAgent(null)}>Cancel</Button>
          </div>
        </Card>
      )}
    </div>
  );
}

/* 3. REPOSITORY MANAGEMENT */
export function RepositoryManagementSection() {
  const qc = useQueryClient();
  const projects = useQuery({ queryKey: ['projects'], queryFn: () => api.get<Project[]>('/api/v1/projects') });
  const repos = useQuery({ queryKey: ['repositories'], queryFn: () => api.get<Repository[]>('/api/v1/repositories') });

  const [owner, setOwner] = useState('nischay237');
  const [name, setName] = useState('employee-management-demo');
  const [accessScope, setAccessScope] = useState('PR_ONLY');
  const [ragQuery, setRagQuery] = useState('');
  const [ragResult, setRagResult] = useState<string | null>(null);

  const connectRepo = useMutation({
    mutationFn: () =>
      api.post('/api/v1/repositories', {
        projectId: projects.data?.[0]?.id,
        owner,
        name,
        accessScope,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['repositories'] }),
  });

  const indexRepo = useMutation({
    mutationFn: (id: string) => api.post(`/api/v1/repositories/${id}/index`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['repositories'] }),
  });

  if (repos.isLoading) return <LoadingState />;
  if (repos.isError) return <ErrorState message={(repos.error as Error).message} />;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Repository Management & Hybrid RAG"
        subtitle="Connect GitHub repositories with least-privilege scopes, AES-256-GCM encrypted credentials, and pgvector + tsvector code indexing."
      />
      <Card className="space-y-3">
        <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Connect GitHub Repository</div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <input value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="GitHub Owner" className="rounded-lg bg-[#F7F8FA] border border-slate-200 px-3 py-2 text-xs text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none" />
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Repository Name" className="rounded-lg bg-[#F7F8FA] border border-slate-200 px-3 py-2 text-xs text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none" />
          <select value={accessScope} onChange={(e) => setAccessScope(e.target.value)} className="rounded-lg bg-[#F7F8FA] border border-slate-200 px-3 py-2 text-xs text-[#0F172A]">
            <option value="READ_ONLY">READ_ONLY</option>
            <option value="PR_ONLY">PR_ONLY</option>
            <option value="STAGING_DEPLOY">STAGING_DEPLOY</option>
          </select>
          <Button onClick={() => connectRepo.mutate()} disabled={!projects.data?.length || connectRepo.isPending}>
            <Plus className="w-3.5 h-3.5" /> Connect Repo
          </Button>
        </div>
      </Card>

      {!repos.data?.length ? (
        <EmptyState title="No repositories connected" description="Connect a GitHub repository above to enable hybrid RAG retrieval and PR workflows." />
      ) : (
        <div className="space-y-3">
          {repos.data.map((r) => (
            <Card key={r.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-semibold text-[#0F172A]">{r.fullName}</span>
                  <StatusBadge status={r.status} />
                  <span className="text-[11px] font-mono text-slate-500">scope: {r.accessScope}</span>
                </div>
                <div className="text-xs text-slate-500 mt-1 font-mono">
                  branch: {r.defaultBranch} · chunks: {r.indexedChunkCount} · last indexed: {r.lastIndexedAt ? new Date(r.lastIndexedAt).toLocaleString() : 'Never'}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => indexRepo.mutate(r.id)}>
                  <RefreshCw className="w-3.5 h-3.5" /> Index RAG
                </Button>
                <Button
                  size="sm"
                  onClick={async () => {
                    const q = ragQuery || 'authentication security controller';
                    try {
                      const res = await api.post<unknown>(`/api/v1/repositories/${r.id}/search`, { query: q, topK: 5 });
                      setRagResult(typeof res === 'string' ? res : JSON.stringify(res, null, 2));
                    } catch (e: unknown) {
                      setRagResult(`Search error: ${e instanceof Error ? e.message : String(e)}`);
                    }
                  }}
                >
                  <Search className="w-3.5 h-3.5" /> Query RAG
                </Button>
              </div>
            </Card>
          ))}
          <Card className="space-y-2">
            <input
              value={ragQuery}
              onChange={(e) => setRagQuery(e.target.value)}
              placeholder="Test hybrid semantic + keyword query against indexed repo..."
              className="w-full rounded-lg bg-[#F7F8FA] border border-slate-200 px-3 py-2 text-xs text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
            />
            {ragResult && (
              <pre className="text-[11px] font-mono bg-[#0F172A] border border-slate-800 rounded-xl p-3.5 overflow-x-auto text-emerald-300">
                {ragResult}
              </pre>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}

/* 4. WORKFLOW BUILDER */
export function WorkflowBuilderSection() {
  const qc = useQueryClient();
  const workflows = useQuery({ queryKey: ['workflows'], queryFn: () => api.get<WorkflowDef[]>('/api/v1/workflows') });
  const [selectedId, setSelectedId] = useState<string>('');
  const [draftGraph, setDraftGraph] = useState<string>('');

  const activeWf = workflows.data?.find((w) => w.id === selectedId) || workflows.data?.[0];

  const updateWf = useMutation({
    mutationFn: () =>
      api.put(`/api/v1/workflows/${activeWf!.id}`, {
        projectId: activeWf!.projectId,
        name: activeWf!.name,
        description: activeWf!.description,
        definitionGraphJson: draftGraph || activeWf!.definitionGraphJson,
        triggerType: activeWf!.triggerType,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['workflows'] }),
  });

  if (workflows.isLoading) return <LoadingState />;
  if (workflows.isError) return <ErrorState message={(workflows.error as Error).message} />;
  if (!activeWf) return <EmptyState title="No workflows found" description="Create a project to initialize a workflow DAG." />;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Visual Workflow Builder (React Flow + LangGraph)"
        subtitle="Inspect, drag, connect, and version the stateful 14-stage multi-agent orchestration graph."
        action={
          <div className="flex items-center gap-2">
            <select
              value={activeWf.id}
              onChange={(e) => {
                setSelectedId(e.target.value);
                setDraftGraph('');
              }}
              className="rounded-lg bg-white border border-slate-300 px-3 py-1.5 text-xs text-[#0F172A]"
            >
              {workflows.data?.map((w) => (
                <option key={w.id} value={w.id}>{w.name} (v{w.version})</option>
              ))}
            </select>
            <Button size="sm" onClick={() => updateWf.mutate()} disabled={updateWf.isPending}>
              <Save className="w-3.5 h-3.5" /> Save Version
            </Button>
          </div>
        }
      />
      <WorkflowCanvas
        graphJson={draftGraph || activeWf.definitionGraphJson}
        onGraphChange={setDraftGraph}
      />
    </div>
  );
}

interface ExecutionTaskItem {
  id: string;
  title: string;
  latencyMs?: number;
}

interface ExecutionToolCallItem {
  id: string;
  toolName: string;
  status: string;
}

interface ExecutionDetailPayload {
  execution: WorkflowExecution;
  tasks?: ExecutionTaskItem[];
  toolCalls?: ExecutionToolCallItem[];
}

/* 5. EXECUTION MONITOR */
export function ExecutionMonitorSection() {
  const qc = useQueryClient();
  const workflows = useQuery({ queryKey: ['workflows'], queryFn: () => api.get<WorkflowDef[]>('/api/v1/workflows') });
  const repos = useQuery({ queryKey: ['repositories'], queryFn: () => api.get<Repository[]>('/api/v1/repositories') });
  const executions = useQuery({
    queryKey: ['executions'],
    queryFn: () => api.get<WorkflowExecution[]>('/api/v1/executions'),
    refetchInterval: 8000,
  });

  const [userRequest, setUserRequest] = useState(FLAGSHIP_PROMPT);
  const [selectedExecId, setSelectedExecId] = useState<string>('');
  const [sseStatus, setSseStatus] = useState<'idle' | 'connecting' | 'connected' | 'reconnecting' | 'closed'>('idle');

  const activeExec: WorkflowExecution | undefined =
    executions.data?.find((e) => e.id === selectedExecId) || executions.data?.[0];
  const streamTargetId = activeExec?.id || '';

  useEffect(() => {
    if (!streamTargetId) {
      setSseStatus('idle');
      return;
    }
    const unsubscribe = subscribeExecutionStream(
      streamTargetId,
      () => {
        void qc.invalidateQueries({ queryKey: ['executions'] });
        void qc.invalidateQueries({ queryKey: ['execution-detail', streamTargetId] });
      },
      (status) => setSseStatus(status)
    );
    return unsubscribe;
  }, [streamTargetId, qc]);

  const detail = useQuery({
    queryKey: ['execution-detail', streamTargetId],
    queryFn: () => api.get<ExecutionDetailPayload>(`/api/v1/executions/${streamTargetId}`),
    enabled: Boolean(streamTargetId),
    refetchInterval: 8000,
  });

  const launch = useMutation({
    mutationFn: () =>
      api.post<WorkflowExecution>(
        '/api/v1/executions',
        {
          workflowId: workflows.data?.[0]?.id,
          repositoryId: repos.data?.[0]?.id || null,
          userRequest,
        },
        { 'Idempotency-Key': `ui-exec-${Date.now()}` }
      ),
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ['executions'] });
      qc.invalidateQueries({ queryKey: ['overview'] });
      setSelectedExecId(created.id);
    },
  });

  const cancel = useMutation({
    mutationFn: (id: string) => api.post(`/api/v1/executions/${id}/cancel`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['executions'] }),
  });

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Execution Monitor"
        subtitle="Trigger end-to-end autonomous workflows with idempotency keys and inspect live 14-stage execution state, tasks, messages, and MCP tool calls."
      />

      <Card className="space-y-3">
        <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Submit Autonomous Engineering Task
        </div>
        <textarea
          rows={2}
          value={userRequest}
          onChange={(e) => setUserRequest(e.target.value)}
          className="w-full rounded-lg bg-[#F7F8FA] border border-slate-200 p-3 text-sm text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-500">
            Flagship Demo Ready · Pre-filled with Spring Boot + PostgreSQL + JWT Employee API specification
          </span>
          <Button onClick={() => launch.mutate()} disabled={!workflows.data?.length || launch.isPending}>
            <Play className="w-3.5 h-3.5" /> {launch.isPending ? 'Dispatching...' : 'Start 14-Stage Workflow'}
          </Button>
        </div>
      </Card>

      {executions.isLoading ? (
        <LoadingState />
      ) : !executions.data?.length ? (
        <EmptyState title="No executions yet" description="Submit the engineering task above to run the stateful LangGraph workflow." />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Card className="lg:col-span-4 space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">Executions</div>
            {executions.data.map((ex) => (
              <button
                key={ex.id}
                onClick={() => setSelectedExecId(ex.id)}
                className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                  activeExec?.id === ex.id
                    ? 'border-[#0F172A] bg-[#F7F8FA] shadow-xs'
                    : 'border-slate-200 bg-white hover:border-slate-400'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <StatusBadge status={ex.status} />
                  <span className="text-[10px] font-mono text-slate-500">{ex.tokensUsed} tok</span>
                </div>
                <div className="text-xs font-medium text-[#0F172A] mt-1.5 line-clamp-2">{ex.userRequest}</div>
                <div className="text-[10px] font-mono text-slate-500 mt-1">{ex.currentStage}</div>
              </button>
            ))}
          </Card>

          <Card className="lg:col-span-8 space-y-4">
            {activeExec && (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={activeExec.status} />
                      <span className="text-xs font-mono text-slate-500">trace: {activeExec.traceId}</span>
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold border ${
                        sseStatus === 'connected'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}>
                        SSE: {sseStatus.toUpperCase()}
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold text-[#0F172A] mt-1.5">{activeExec.userRequest}</h3>
                  </div>
                  {activeExec.status === 'RUNNING' && (
                    <Button variant="danger" size="sm" onClick={() => cancel.mutate(activeExec.id)}>
                      <Ban className="w-3.5 h-3.5" /> Cancel
                    </Button>
                  )}
                </div>

                <div>
                  <div className="text-xs font-medium text-slate-500 mb-2">14-Stage Pipeline Progress</div>
                  <div className="flex flex-wrap gap-1.5">
                    {CANONICAL_STAGES.map((stage) => {
                      const activeIdx = CANONICAL_STAGES.indexOf(activeExec.currentStage);
                      const idx = CANONICAL_STAGES.indexOf(stage);
                      const isCurrent = stage === activeExec.currentStage;
                      const isDone = idx < activeIdx || activeExec.status === 'SUCCEEDED';
                      return (
                        <span
                          key={stage}
                          className={`px-2 py-1 rounded-md text-[10px] font-mono font-medium border ${
                            isCurrent
                              ? 'bg-[#0F172A] border-[#0F172A] text-white'
                              : isDone
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                              : 'bg-[#F7F8FA] border-slate-200 text-slate-400'
                          }`}
                        >
                          {stage}
                        </span>
                      );
                    })}
                  </div>
                </div>

                {detail.data && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-200">
                    <div>
                      <div className="text-xs font-semibold text-[#0F172A] mb-2">
                        Tasks ({detail.data.tasks?.length || 0})
                      </div>
                      <div className="space-y-1.5 max-h-60 overflow-y-auto">
                        {(detail.data.tasks || []).map((t: ExecutionTaskItem) => (
                          <div key={t.id} className="p-2.5 rounded-lg bg-[#F7F8FA] border border-slate-200 text-xs flex items-center justify-between">
                            <span className="truncate text-[#0F172A]">{t.title}</span>
                            <span className="font-mono text-[10px] text-slate-500">{t.latencyMs ?? 0}ms</span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-[#0F172A] mb-2">
                        MCP Tool Calls ({detail.data.toolCalls?.length || 0})
                      </div>
                      <div className="space-y-1.5 max-h-60 overflow-y-auto">
                        {(detail.data.toolCalls || []).map((tc: ExecutionToolCallItem) => (
                          <div key={tc.id} className="p-2.5 rounded-lg bg-[#F7F8FA] border border-slate-200 text-xs flex items-center justify-between">
                            <span className="font-mono text-indigo-700 font-medium">{tc.toolName}</span>
                            <StatusBadge status={tc.status} />
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
