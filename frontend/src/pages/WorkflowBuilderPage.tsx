import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addEdge,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
} from '@xyflow/react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  Play,
  Plus,
  Redo2,
  Save,
  Search,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import { api } from '@/api/client';
import { useUiStore } from '@/stores/uiStore';
import type { Project, Repository, WorkflowDef, WorkflowExecution } from '@/types/apex';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingSkeleton,
  Modal,
  PageHeader,
  Select,
  StatusBadge,
  Textarea,
} from '@/components/ui';
import { WorkflowCanvas, validateWorkflowGraph } from '@/components/workflow/WorkflowCanvas';
import {
  inferNodeCategory,
  NODE_CATEGORY_META,
  type ApexFlowNode,
  type NodeExecutionState,
  type WorkflowNodeCategory,
} from '@/components/workflow/WorkflowNode';
import { parseJsonSafe } from '@/utils/formatters';

interface RawGraphPayload {
  nodes?: Array<{
    id: string;
    type?: string;
    position?: { x: number; y: number };
    data?: {
      label?: string;
      stage?: string;
      agent?: string;
      category?: string;
      inputSchema?: string;
      outputSchema?: string;
      maxRetries?: number;
    };
  }>;
  edges?: Array<{ id: string; source: string; target: string; label?: string }>;
}

interface HistorySnapshot {
  nodes: ApexFlowNode[];
  edges: Edge[];
}

export function WorkflowBuilderPage() {
  const qc = useQueryClient();
  const { selectedProjectId, setActiveRoute, pushToast } = useUiStore();

  const projects = useQuery({ queryKey: ['projects'], queryFn: () => api.get<Project[]>('/api/v1/projects') });
  const repos = useQuery({ queryKey: ['repositories'], queryFn: () => api.get<Repository[]>('/api/v1/repositories') });
  const workflows = useQuery({ queryKey: ['workflows'], queryFn: () => api.get<WorkflowDef[]>('/api/v1/workflows') });
  const executions = useQuery({
    queryKey: ['executions'],
    queryFn: () => api.get<WorkflowExecution[]>('/api/v1/executions'),
    refetchInterval: 6000,
  });

  const scopedWorkflows = useMemo(
    () => (workflows.data || []).filter((w) => !selectedProjectId || w.projectId === selectedProjectId),
    [workflows.data, selectedProjectId]
  );

  const [selectedWfId, setSelectedWfId] = useState('');
  const activeWf = scopedWorkflows.find((w) => w.id === selectedWfId) || scopedWorkflows[0] || null;

  const [nodes, setNodes, onNodesChange] = useNodesState<ApexFlowNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [history, setHistory] = useState<HistorySnapshot[]>([]);
  const [future, setFuture] = useState<HistorySnapshot[]>([]);
  const [newWfOpen, setNewWfOpen] = useState(false);
  const [newWfName, setNewWfName] = useState('');
  const [newWfDesc, setNewWfDesc] = useState('');
  const [runModalOpen, setRunModalOpen] = useState(false);
  const [runPrompt, setRunPrompt] = useState('Fix the authentication bug in this GitHub repository.');

  // Latest real execution bound to this workflow (drives honest live node states, never fake timers)
  const latestExec = useMemo(
    () => (executions.data || []).find((e) => activeWf && e.workflowId === activeWf.id) || null,
    [executions.data, activeWf]
  );

  useEffect(() => {
    if (!activeWf) return;
    const raw = parseJsonSafe<RawGraphPayload>(activeWf.definitionGraphJson, { nodes: [], edges: [] });
    const parsedNodes: ApexFlowNode[] = (raw.nodes || []).map((n, idx) => ({
      id: n.id,
      type: 'apexNode',
      position: n.position || { x: (idx % 4) * 265, y: Math.floor(idx / 4) * 120 },
      data: {
        label: n.data?.label || n.id,
        category: inferNodeCategory(n),
        agent: n.data?.agent || '',
        stage: n.data?.stage || '',
        inputSchema: n.data?.inputSchema || '{}',
        outputSchema: n.data?.outputSchema || '{}',
        maxRetries: n.data?.maxRetries ?? 2,
      },
    }));
    const parsedEdges: Edge[] = (raw.edges || []).map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      label: e.label,
      style: { stroke: '#7C8CFF', strokeWidth: 1.5 },
    }));
    setNodes(parsedNodes);
    setEdges(parsedEdges);
    setHistory([]);
    setFuture([]);
    setSelectedNodeId(null);
  }, [activeWf?.id, activeWf?.version, setNodes, setEdges]);

  const validationIssues = useMemo(() => validateWorkflowGraph(nodes, edges), [nodes, edges]);
  const errorNodeIds = useMemo(
    () => new Set(validationIssues.filter((i) => i.severity === 'error' && i.nodeId).map((i) => i.nodeId!)),
    [validationIssues]
  );

  // Project real latest execution status onto nodes without mutating saved graph
  const decoratedNodes = useMemo(() => {
    return nodes.map((n) => {
      let executionStatus: NodeExecutionState = 'idle';
      if (latestExec) {
        const stage = (n.data.stage || n.data.label || '').toUpperCase().replace(/\s+/g, '_');
        if (latestExec.status === 'SUCCEEDED') {
          executionStatus = 'completed';
        } else if (stage && latestExec.currentStage.toUpperCase() === stage) {
          executionStatus =
            latestExec.status === 'FAILED'
              ? 'failed'
              : latestExec.status === 'AWAITING_APPROVAL'
              ? 'waiting_approval'
              : 'running';
        }
      }
      return {
        ...n,
        data: {
          ...n.data,
          hasError: errorNodeIds.has(n.id),
          executionStatus,
        },
      };
    });
  }, [nodes, latestExec, errorNodeIds]);

  const decoratedEdges = useMemo(
    () =>
      edges.map((e) => ({
        ...e,
        animated: latestExec?.status === 'RUNNING',
      })),
    [edges, latestExec?.status]
  );

  const pushHistory = useCallback(() => {
    setHistory((h) => [...h.slice(-24), { nodes, edges }]);
    setFuture([]);
  }, [nodes, edges]);

  const handleUndo = () => {
    if (!history.length) return;
    const prev = history[history.length - 1];
    setFuture((f) => [{ nodes, edges }, ...f]);
    setHistory((h) => h.slice(0, -1));
    setNodes(prev.nodes);
    setEdges(prev.edges);
  };

  const handleRedo = () => {
    if (!future.length) return;
    const next = future[0];
    setHistory((h) => [...h, { nodes, edges }]);
    setFuture((f) => f.slice(1));
    setNodes(next.nodes);
    setEdges(next.edges);
  };

  const onConnect = useCallback(
    (params: Connection) => {
      if (params.source === params.target) return;
      pushHistory();
      setEdges((eds) => addEdge({ ...params, style: { stroke: '#7C8CFF', strokeWidth: 1.5 } }, eds));
    },
    [pushHistory, setEdges]
  );

  const addNodeOfCategory = (category: WorkflowNodeCategory) => {
    pushHistory();
    const meta = NODE_CATEGORY_META[category];
    const id = `${category}-${Date.now().toString(36)}`;
    const next: ApexFlowNode = {
      id,
      type: 'apexNode',
      position: { x: 120 + (nodes.length % 4) * 260, y: 80 + Math.floor(nodes.length / 4) * 115 },
      data: {
        label: meta.label,
        category,
        agent: category === 'ai_agent' ? 'swe' : category === 'security_scan' ? 'security' : '',
        stage: category.toUpperCase(),
        maxRetries: 2,
      },
    };
    setNodes((prev) => [...prev, next]);
    setSelectedNodeId(id);
  };

  const duplicateSelected = () => {
    const src = nodes.find((n) => n.id === selectedNodeId);
    if (!src) return;
    pushHistory();
    const copyId = `${src.data.category}-${Date.now().toString(36)}`;
    setNodes((prev) => [
      ...prev,
      {
        ...src,
        id: copyId,
        position: { x: src.position.x + 36, y: src.position.y + 36 },
        data: { ...src.data, label: `${src.data.label} (copy)` },
      },
    ]);
    setSelectedNodeId(copyId);
  };

  const deleteSelected = () => {
    if (!selectedNodeId) return;
    pushHistory();
    setNodes((prev) => prev.filter((n) => n.id !== selectedNodeId));
    setEdges((prev) => prev.filter((e) => e.source !== selectedNodeId && e.target !== selectedNodeId));
    setSelectedNodeId(null);
  };

  const serializeGraph = () =>
    JSON.stringify(
      {
        nodes: nodes.map((n) => ({ id: n.id, type: n.data.category, position: n.position, data: n.data })),
        edges: edges.map((e) => ({ id: e.id, source: e.source, target: e.target, label: e.label })),
      },
      null,
      2
    );

  const saveMutation = useMutation({
    mutationFn: () =>
      api.put<WorkflowDef>(`/api/v1/workflows/${activeWf!.id}`, {
        projectId: activeWf!.projectId,
        name: activeWf!.name,
        description: activeWf!.description,
        definitionGraphJson: serializeGraph(),
        triggerType: activeWf!.triggerType,
      }),
    onSuccess: (saved) => {
      void qc.invalidateQueries({ queryKey: ['workflows'] });
      pushToast({ tone: 'success', title: `Saved ${saved.name} v${saved.version}` });
    },
    onError: (err) => {
      pushToast({ tone: 'error', title: 'Save failed', description: err instanceof Error ? err.message : String(err) });
    },
  });

  const createWfMutation = useMutation({
    mutationFn: () =>
      api.post<WorkflowDef>('/api/v1/workflows', {
        projectId: selectedProjectId || projects.data?.[0]?.id,
        name: newWfName.trim(),
        description: newWfDesc.trim() || undefined,
        triggerType: 'MANUAL',
      }),
    onSuccess: (created) => {
      void qc.invalidateQueries({ queryKey: ['workflows'] });
      setSelectedWfId(created.id);
      setNewWfOpen(false);
      setNewWfName('');
      setNewWfDesc('');
      pushToast({ tone: 'success', title: 'Workflow created', description: created.name });
    },
  });

  const runMutation = useMutation({
    mutationFn: () =>
      api.post<WorkflowExecution>(
        '/api/v1/executions',
        {
          workflowId: activeWf!.id,
          repositoryId: repos.data?.[0]?.id || null,
          userRequest: runPrompt.trim(),
        },
        { 'Idempotency-Key': `wf-ui-${Date.now()}` }
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['executions'] });
      setRunModalOpen(false);
      pushToast({ tone: 'success', title: 'Workflow execution dispatched', description: 'Opening Execution Monitor.' });
      setActiveRoute('executions');
    },
    onError: (err) => {
      pushToast({ tone: 'error', title: 'Dispatch failed', description: err instanceof Error ? err.message : String(err) });
    },
  });

  const exportJson = () => {
    const blob = new Blob([serializeGraph()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeWf?.name || 'workflow'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseJsonSafe<RawGraphPayload>(String(reader.result || ''), {});
      if (!parsed.nodes?.length) {
        pushToast({ tone: 'error', title: 'Invalid workflow JSON', description: 'Expected a JSON object with a non-empty nodes array.' });
        return;
      }
      pushHistory();
      setNodes(
        parsed.nodes.map((n, idx) => ({
          id: n.id,
          type: 'apexNode',
          position: n.position || { x: (idx % 4) * 260, y: Math.floor(idx / 4) * 115 },
          data: {
            label: n.data?.label || n.id,
            category: inferNodeCategory(n),
            agent: n.data?.agent || '',
            stage: n.data?.stage || '',
            maxRetries: n.data?.maxRetries ?? 2,
          },
        }))
      );
      setEdges((parsed.edges || []).map((ed) => ({ ...ed, style: { stroke: '#7C8CFF', strokeWidth: 1.5 } })));
      pushToast({ tone: 'success', title: 'Workflow graph imported' });
    };
    reader.readAsText(file);
  };

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) || null;
  const updateSelectedNode = (patch: Partial<ApexFlowNode['data']>) => {
    if (!selectedNodeId) return;
    setNodes((prev) => prev.map((n) => (n.id === selectedNodeId ? { ...n, data: { ...n.data, ...patch } } : n)));
  };

  const paletteItems = (Object.keys(NODE_CATEGORY_META) as WorkflowNodeCategory[]).filter((cat) =>
    NODE_CATEGORY_META[cat].label.toLowerCase().includes(paletteQuery.trim().toLowerCase())
  );

  if (workflows.isLoading) return <LoadingSkeleton rows={4} />;
  if (workflows.isError) return <ErrorState message={(workflows.error as Error).message} onRetry={() => void workflows.refetch()} />;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Workflow Builder"
        subtitle="Author, validate, version, and execute stateful multi-agent LangGraph pipelines."
        action={
          <>
            <Select
              value={activeWf?.id || ''}
              onChange={(e) => setSelectedWfId(e.target.value)}
              className="w-56 h-8 text-[12px]"
              aria-label="Select workflow"
            >
              {scopedWorkflows.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} (v{w.version})
                </option>
              ))}
            </Select>
            <Button size="sm" variant="secondary" onClick={() => setNewWfOpen(true)}>
              <Plus className="w-3.5 h-3.5" /> New
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => saveMutation.mutate()}
              disabled={!activeWf || validationIssues.some((i) => i.severity === 'error') || saveMutation.isPending}
            >
              <Save className="w-3.5 h-3.5" /> Save v{(activeWf?.version || 0) + 1}
            </Button>
            <Button size="sm" onClick={() => setRunModalOpen(true)} disabled={!activeWf}>
              <Play className="w-3.5 h-3.5" /> Execute
            </Button>
          </>
        }
      />

      {!activeWf ? (
        <EmptyState
          title="No workflows in this scope"
          description="Create a workflow to author a multi-agent DAG with human approval gates and deterministic verification stages."
          action={
            <Button size="sm" onClick={() => setNewWfOpen(true)}>
              <Plus className="w-3.5 h-3.5" /> Create Workflow
            </Button>
          }
        />
      ) : (
        <>
          {/* Compact Toolbar: Undo/Redo, Export/Import, Validation Status, Live Sync */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[var(--border-secondary)] bg-[var(--bg-card)] px-3 py-2 text-[12px]">
            <div className="flex flex-wrap items-center gap-1.5">
              <Button size="xs" variant="ghost" onClick={handleUndo} disabled={!history.length} title="Undo">
                <Undo2 className="w-3.5 h-3.5" /> Undo
              </Button>
              <Button size="xs" variant="ghost" onClick={handleRedo} disabled={!future.length} title="Redo">
                <Redo2 className="w-3.5 h-3.5" /> Redo
              </Button>
              <Button size="xs" variant="ghost" onClick={exportJson}>
                <Download className="w-3.5 h-3.5" /> Export JSON
              </Button>
              <label className="h-7 px-2.5 rounded-[7px] hover:bg-[var(--bg-elevated)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" /> Import JSON
                <input type="file" accept="application/json" onChange={importJson} className="hidden" />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {validationIssues.length === 0 ? (
                <span className="inline-flex items-center gap-1 text-[11.5px] text-[var(--semantic-success)]">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Graph valid ({nodes.length} nodes · {edges.length} edges)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11.5px] text-[var(--semantic-warning)]">
                  <AlertTriangle className="w-3.5 h-3.5" /> {validationIssues.length} validation notice(s)
                </span>
              )}
              {latestExec && (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[var(--text-muted)]">
                  Latest run: <StatusBadge status={latestExec.status} compact />
                </span>
              )}
            </div>
          </div>

          {/* 3-Column Visual Editor: Node Library | React Flow Canvas | Node & Graph Inspector */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            {/* Left: Searchable 18-Node Library */}
            <Card className="xl:col-span-2 space-y-2.5" padding="sm">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Node Library (18)
              </div>
              <div className="relative">
                <Search className="w-3 h-3 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={paletteQuery}
                  onChange={(e) => setPaletteQuery(e.target.value)}
                  placeholder="Filter nodes..."
                  className="w-full h-7 pl-7 pr-2 rounded-[6px] border border-[var(--border-primary)] bg-[var(--bg-secondary)] text-[11.5px] text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
              </div>
              <div className="max-h-[468px] overflow-y-auto space-y-1 pr-0.5">
                {paletteItems.map((cat) => {
                  const meta = NODE_CATEGORY_META[cat];
                  const Icon = meta.icon;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => addNodeOfCategory(cat)}
                      className="w-full text-left px-2.5 py-1.5 rounded-[7px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] hover:border-[var(--accent-primary-border)] hover:bg-[var(--bg-elevated)] flex items-center gap-2 text-[12px] text-[var(--text-primary)] transition-colors cursor-pointer"
                    >
                      <Icon className={`w-3.5 h-3.5 shrink-0 ${meta.accent}`} />
                      <span className="truncate">{meta.label}</span>
                    </button>
                  );
                })}
              </div>
            </Card>

            {/* Center: Interactive Canvas */}
            <div className="xl:col-span-7">
              <WorkflowCanvas
                nodes={decoratedNodes}
                edges={decoratedEdges}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                onConnect={onConnect}
                onSelectNode={setSelectedNodeId}
              />
            </div>

            {/* Right: Node Configuration & Validation Panel */}
            <Card className="xl:col-span-3 space-y-4" padding="md">
              {selectedNode ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-semibold text-[var(--text-primary)]">Node Configuration</span>
                    <div className="flex items-center gap-1">
                      <Button size="xs" variant="ghost" onClick={duplicateSelected} title="Duplicate node">
                        <Copy className="w-3.5 h-3.5" />
                      </Button>
                      <Button size="xs" variant="ghost" onClick={deleteSelected} title="Delete node">
                        <Trash2 className="w-3.5 h-3.5 text-[var(--semantic-error)]" />
                      </Button>
                    </div>
                  </div>
                  <div className="text-[11px] font-mono text-[var(--text-muted)]">id: {selectedNode.id}</div>

                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">Label</label>
                    <Input
                      value={selectedNode.data.label}
                      onChange={(e) => updateSelectedNode({ label: e.target.value })}
                      className="h-8 text-[12px]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">Node Category</label>
                    <Select
                      value={selectedNode.data.category}
                      onChange={(e) => updateSelectedNode({ category: e.target.value as WorkflowNodeCategory })}
                      className="h-8 text-[12px]"
                    >
                      {(Object.keys(NODE_CATEGORY_META) as WorkflowNodeCategory[]).map((cat) => (
                        <option key={cat} value={cat}>
                          {NODE_CATEGORY_META[cat].label}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">Agent Code</label>
                      <Input
                        value={selectedNode.data.agent || ''}
                        onChange={(e) => updateSelectedNode({ agent: e.target.value })}
                        placeholder="swe, qa, security"
                        className="h-8 text-[12px] font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">Max Retries</label>
                      <Input
                        type="number"
                        min={0}
                        max={5}
                        value={selectedNode.data.maxRetries ?? 2}
                        onChange={(e) => updateSelectedNode({ maxRetries: Number(e.target.value) })}
                        className="h-8 text-[12px] font-mono"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">Stage Key</label>
                    <Input
                      value={selectedNode.data.stage || ''}
                      onChange={(e) => updateSelectedNode({ stage: e.target.value })}
                      className="h-8 text-[12px] font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">Input / Output Schema</label>
                    <Textarea
                      rows={2}
                      value={selectedNode.data.inputSchema || '{}'}
                      onChange={(e) => updateSelectedNode({ inputSchema: e.target.value })}
                      className="text-[11px] font-mono"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-3 text-[12px]">
                  <div className="text-[13px] font-semibold text-[var(--text-primary)]">Workflow Properties</div>
                  <div className="space-y-1.5 text-[var(--text-secondary)]">
                    <div className="flex justify-between">
                      <span className="text-[var(--text-muted)]">Version</span>
                      <span className="font-mono text-[var(--text-primary)]">v{activeWf.version}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--text-muted)]">Trigger</span>
                      <span className="font-mono text-[var(--text-primary)]">{activeWf.triggerType}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--text-muted)]">Nodes / Edges</span>
                      <span className="font-mono text-[var(--text-primary)] tabular-nums">
                        {nodes.length} / {edges.length}
                      </span>
                    </div>
                  </div>
                  <p className="text-[11.5px] text-[var(--text-muted)]">
                    Select any node on the canvas to configure agent binding, retry ceilings, stage mapping, or input/output schemas.
                  </p>
                </div>
              )}

              {validationIssues.length > 0 && (
                <div className="pt-3 border-t border-[var(--border-secondary)] space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Validation Diagnostics
                  </div>
                  {validationIssues.map((iss, idx) => (
                    <div
                      key={idx}
                      className={`text-[11.5px] px-2.5 py-1.5 rounded-[6px] border ${
                        iss.severity === 'error'
                          ? 'border-[var(--semantic-error-border)] bg-[var(--semantic-error-soft)] text-[var(--semantic-error)]'
                          : 'border-[var(--semantic-warning-border)] bg-[var(--semantic-warning-soft)] text-[var(--semantic-warning)]'
                      }`}
                    >
                      {iss.message}
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </>
      )}

      <Modal
        open={newWfOpen}
        onClose={() => setNewWfOpen(false)}
        title="Create Workflow Definition"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setNewWfOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => createWfMutation.mutate()}
              disabled={!newWfName.trim() || !projects.data?.length || createWfMutation.isPending}
            >
              Create Workflow
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Workflow Name</label>
            <Input value={newWfName} onChange={(e) => setNewWfName(e.target.value)} placeholder="Auth Bug Fix & Security Release" />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Description</label>
            <Textarea rows={2} value={newWfDesc} onChange={(e) => setNewWfDesc(e.target.value)} />
          </div>
        </div>
      </Modal>

      <Modal
        open={runModalOpen}
        onClose={() => setRunModalOpen(false)}
        title={`Execute "${activeWf?.name || ''}"`}
        description="Dispatches a real idempotent execution to the Spring Boot Control Plane and LangGraph AI Engine."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setRunModalOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => runMutation.mutate()}
              disabled={!runPrompt.trim() || runMutation.isPending}
            >
              <Play className="w-3.5 h-3.5" /> {runMutation.isPending ? 'Dispatching...' : 'Start Execution'}
            </Button>
          </>
        }
      >
        <div>
          <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
            Engineering Task Prompt
          </label>
          <Textarea rows={3} value={runPrompt} onChange={(e) => setRunPrompt(e.target.value)} />
        </div>
      </Modal>
    </div>
  );
}
