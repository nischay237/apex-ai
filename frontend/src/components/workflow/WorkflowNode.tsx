import React from 'react';
import { Handle, Position, type NodeProps, type Node } from '@xyflow/react';
import { clsx } from 'clsx';
import {
  Activity,
  AlertCircle,
  Bot,
  Cpu,
  Database,
  Flag,
  FlaskConical,
  GitBranch,
  GitFork,
  Globe,
  Lock,
  Play,
  Plug,
  Rocket,
  Search,
  Shield,
  Sparkles,
  Terminal,
  Wrench,
} from 'lucide-react';

export type WorkflowNodeCategory =
  | 'trigger'
  | 'orchestrator'
  | 'ai_agent'
  | 'llm_call'
  | 'tool'
  | 'mcp'
  | 'rag_retrieval'
  | 'conditional'
  | 'parallel'
  | 'human_approval'
  | 'api_request'
  | 'database'
  | 'code_execution'
  | 'unit_test'
  | 'security_scan'
  | 'deployment'
  | 'monitoring'
  | 'end';

export type NodeExecutionState = 'idle' | 'running' | 'completed' | 'failed' | 'waiting_approval';

export interface WorkflowNodeData extends Record<string, unknown> {
  label: string;
  category: WorkflowNodeCategory;
  agent?: string;
  stage?: string;
  inputSchema?: string;
  outputSchema?: string;
  maxRetries?: number;
  executionStatus?: NodeExecutionState;
  latencyMs?: number;
  hasError?: boolean;
}

export type ApexFlowNode = Node<WorkflowNodeData, 'apexNode'>;

export const NODE_CATEGORY_META: Record<
  WorkflowNodeCategory,
  { label: string; short: string; icon: React.ComponentType<{ className?: string }>; accent: string }
> = {
  trigger: { label: 'Trigger', short: 'TRG', icon: Play, accent: 'text-[var(--semantic-info)]' },
  orchestrator: { label: 'Orchestrator', short: 'ORC', icon: Cpu, accent: 'text-[var(--accent-primary)]' },
  ai_agent: { label: 'AI Agent', short: 'AGT', icon: Bot, accent: 'text-[var(--accent-primary)]' },
  llm_call: { label: 'LLM', short: 'LLM', icon: Sparkles, accent: 'text-[var(--accent-primary)]' },
  tool: { label: 'Tool', short: 'TOOL', icon: Wrench, accent: 'text-[var(--semantic-info)]' },
  mcp: { label: 'MCP', short: 'MCP', icon: Plug, accent: 'text-[var(--semantic-info)]' },
  rag_retrieval: { label: 'RAG Retrieval', short: 'RAG', icon: Search, accent: 'text-[var(--accent-primary)]' },
  conditional: { label: 'Conditional', short: 'IF', icon: GitBranch, accent: 'text-[var(--semantic-warning)]' },
  parallel: { label: 'Parallel', short: 'PAR', icon: GitFork, accent: 'text-[var(--semantic-info)]' },
  human_approval: { label: 'Human Approval', short: 'GATE', icon: Lock, accent: 'text-[var(--semantic-warning)]' },
  api_request: { label: 'API Request', short: 'API', icon: Globe, accent: 'text-[var(--semantic-info)]' },
  database: { label: 'Database', short: 'DB', icon: Database, accent: 'text-[var(--text-secondary)]' },
  code_execution: { label: 'Code Execution', short: 'SANDBOX', icon: Terminal, accent: 'text-[var(--semantic-info)]' },
  unit_test: { label: 'Unit Test', short: 'TEST', icon: FlaskConical, accent: 'text-[var(--semantic-success)]' },
  security_scan: { label: 'Security Scan', short: 'SAST', icon: Shield, accent: 'text-[var(--semantic-warning)]' },
  deployment: { label: 'Deployment', short: 'DEP', icon: Rocket, accent: 'text-[var(--semantic-success)]' },
  monitoring: { label: 'Monitoring', short: 'SRE', icon: Activity, accent: 'text-[var(--semantic-info)]' },
  end: { label: 'End', short: 'END', icon: Flag, accent: 'text-[var(--semantic-success)]' },
};

export function inferNodeCategory(raw: {
  type?: string;
  id?: string;
  data?: { stage?: string; agent?: string; category?: string };
}): WorkflowNodeCategory {
  const cat = raw.data?.category as WorkflowNodeCategory | undefined;
  if (cat && cat in NODE_CATEGORY_META) return cat;
  const hay = `${raw.type || ''} ${raw.id || ''} ${raw.data?.stage || ''} ${raw.data?.agent || ''}`.toLowerCase();
  if (hay.includes('gate') || hay.includes('approval')) return 'human_approval';
  if (hay.includes('security') || hay.includes('scan')) return 'security_scan';
  if (hay.includes('test') || hay.includes('qa')) return 'unit_test';
  if (hay.includes('deploy') || hay.includes('staging')) return 'deployment';
  if (hay.includes('health') || hay.includes('sre') || hay.includes('monitor')) return 'monitoring';
  if (hay.includes('rag') || hay.includes('repo')) return 'rag_retrieval';
  if (hay.includes('orchestr')) return 'orchestrator';
  if (hay.includes('code') || hay.includes('sandbox')) return 'code_execution';
  if (hay.includes('complete') || hay.includes('end')) return 'end';
  if (hay.includes('require') || hay.includes('trigger')) return 'trigger';
  if (hay.includes('branch') || hay.includes('cond')) return 'conditional';
  if (hay.includes('parallel')) return 'parallel';
  if (hay.includes('mcp')) return 'mcp';
  if (hay.includes('db') || hay.includes('sql')) return 'database';
  return 'ai_agent';
}

export const WorkflowNode = React.memo(function WorkflowNode({ data, selected }: NodeProps<ApexFlowNode>) {
  const category = (data.category in NODE_CATEGORY_META ? data.category : 'ai_agent') as WorkflowNodeCategory;
  const meta = NODE_CATEGORY_META[category];
  const Icon = meta.icon;
  const execState = data.executionStatus || 'idle';

  const statusBorder =
    data.hasError || execState === 'failed'
      ? 'border-[var(--semantic-error)]'
      : execState === 'running'
      ? 'border-[var(--semantic-info)] ring-1 ring-[var(--semantic-info)]'
      : execState === 'waiting_approval'
      ? 'border-[var(--semantic-warning)] ring-1 ring-[var(--semantic-warning)]'
      : execState === 'completed'
      ? 'border-[var(--semantic-success-border)]'
      : selected
      ? 'border-[var(--accent-primary)] ring-1 ring-[var(--accent-primary)]'
      : 'border-[var(--border-primary)] hover:border-[var(--text-muted)]';

  const statusDot =
    execState === 'completed'
      ? 'bg-[var(--semantic-success)]'
      : execState === 'running'
      ? 'bg-[var(--semantic-info)]'
      : execState === 'waiting_approval'
      ? 'bg-[var(--semantic-warning)]'
      : execState === 'failed'
      ? 'bg-[var(--semantic-error)]'
      : 'bg-[var(--border-primary)]';

  return (
    <div
      className={clsx(
        'w-[228px] rounded-[9px] border bg-[var(--bg-card)] px-3 py-2.5 transition-colors',
        statusBorder
      )}
      style={{ boxShadow: 'var(--shadow-elevated)' }}
    >
      {category !== 'trigger' && (
        <Handle
          type="target"
          position={Position.Left}
          className="!w-2 !h-2 !bg-[var(--accent-primary)] !border !border-[var(--bg-card)]"
        />
      )}

      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
          <Icon className={clsx('w-3.5 h-3.5 shrink-0', meta.accent)} />
          {meta.label}
        </span>
        <div className="flex items-center gap-1.5">
          {data.hasError && (
            <AlertCircle className="w-3.5 h-3.5 text-[var(--semantic-error)] shrink-0" aria-label="Validation error" />
          )}
          <span className={clsx('w-2 h-2 rounded-full', statusDot)} title={`Status: ${execState}`} />
        </div>
      </div>

      <div className="text-[12.5px] font-medium text-[var(--text-primary)] truncate">
        {data.label || 'Untitled node'}
      </div>

      <div className="mt-1 flex items-center justify-between gap-2 text-[10.5px] font-mono text-[var(--text-muted)]">
        <span className="truncate">{data.agent ? `agent:${data.agent}` : data.stage || meta.short}</span>
        {data.latencyMs != null ? (
          <span className="tabular-nums text-[var(--text-secondary)]">{data.latencyMs}ms</span>
        ) : data.maxRetries ? (
          <span className="tabular-nums">retry:{data.maxRetries}</span>
        ) : null}
      </div>

      {category !== 'end' && (
        <Handle
          type="source"
          position={Position.Right}
          className="!w-2 !h-2 !bg-[var(--accent-primary)] !border !border-[var(--bg-card)]"
        />
      )}
    </div>
  );
});
