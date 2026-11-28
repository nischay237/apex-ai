import React, { useState } from 'react';
import { clsx } from 'clsx';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Lock,
  Search,
  ShieldAlert,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import { Button, StatusBadge } from './Primitives';
import type { ApprovalRecord } from '@/types/apex';
import { formatDurationMs, formatRelativeTime } from '@/utils/formatters';

/* ── EXECUTION TIMELINE ────────────────────────────────────────────────── */
export interface TimelineStageItem {
  key: string;
  label: string;
  status: 'done' | 'active' | 'waiting' | 'failed' | 'pending';
  subtitle?: string;
  durationMs?: number | null;
}

export function ExecutionTimeline({
  stages,
  selectedKey,
  onSelect,
}: {
  stages: TimelineStageItem[];
  selectedKey?: string;
  onSelect?: (key: string) => void;
}) {
  return (
    <ol className="space-y-1" aria-label="Workflow execution timeline">
      {stages.map((st, idx) => {
        const dot =
          st.status === 'done'
            ? 'bg-[var(--semantic-success)]'
            : st.status === 'active'
            ? 'bg-[var(--semantic-info)]'
            : st.status === 'waiting'
            ? 'bg-[var(--semantic-warning)]'
            : st.status === 'failed'
            ? 'bg-[var(--semantic-error)]'
            : 'bg-[var(--border-primary)]';

        const active = selectedKey === st.key;
        return (
          <li key={st.key}>
            <button
              type="button"
              onClick={() => onSelect?.(st.key)}
              className={clsx(
                'w-full text-left px-3 py-2 rounded-[8px] border transition-colors flex items-start gap-3',
                onSelect ? 'cursor-pointer' : 'cursor-default',
                active
                  ? 'border-[var(--accent-primary-border)] bg-[var(--accent-primary-soft)]'
                  : 'border-transparent hover:bg-[var(--bg-elevated)]'
              )}
            >
              <div className="flex flex-col items-center pt-1 shrink-0">
                <span className={clsx('w-2 h-2 rounded-full', dot)} />
                {idx < stages.length - 1 && (
                  <span className="w-px h-5 bg-[var(--border-secondary)] mt-1" aria-hidden="true" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-[var(--text-primary)] truncate">
                    {st.label}
                  </span>
                  {st.durationMs != null && (
                    <span className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums shrink-0">
                      {formatDurationMs(st.durationMs)}
                    </span>
                  )}
                </div>
                {st.subtitle && (
                  <div className="text-[11px] font-mono text-[var(--text-muted)] truncate mt-0.5">
                    {st.subtitle}
                  </div>
                )}
              </div>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/* ── LOG VIEWER ────────────────────────────────────────────────────────── */
export function LogViewer({
  content,
  title = 'Execution output',
  maxHeight = 'max-h-80',
}: {
  content: string;
  title?: string;
  maxHeight?: string;
}) {
  const [filter, setFilter] = useState('');
  const [copied, setCopied] = useState(false);

  const lines = (content || '').split('\n');
  const visible = filter.trim()
    ? lines
        .map((text, idx) => ({ lineNo: idx + 1, text }))
        .filter((l) => l.text.toLowerCase().includes(filter.toLowerCase()))
    : lines.map((text, idx) => ({ lineNo: idx + 1, text }));

  const copyLogs = () => {
    void navigator.clipboard?.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="rounded-[10px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] overflow-hidden">
      <div className="px-3 py-2 border-b border-[var(--border-secondary)] flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-mono font-medium text-[var(--text-secondary)]">
          {title} ({visible.length} lines)
        </span>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3 h-3 text-[var(--text-muted)] absolute left-2 top-1/2 -translate-y-1/2" />
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter logs..."
              className="h-7 pl-6 pr-2 rounded-[6px] border border-[var(--border-primary)] bg-[var(--bg-card)] text-[11px] font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)] w-36"
            />
          </div>
          <Button size="xs" variant="ghost" onClick={copyLogs}>
            {copied ? <Check className="w-3 h-3 text-[var(--semantic-success)]" /> : <Copy className="w-3 h-3" />}
            {copied ? 'Copied' : 'Copy'}
          </Button>
        </div>
      </div>
      <div className={clsx('overflow-auto p-3 font-mono text-[11.5px] leading-relaxed', maxHeight)}>
        {visible.length === 0 ? (
          <div className="text-[var(--text-muted)] py-3 text-center">No matching log lines.</div>
        ) : (
          visible.map((row) => (
            <div key={row.lineNo} className="flex gap-3 hover:bg-[var(--bg-elevated)] px-1 rounded">
              <span className="w-8 text-right select-none text-[var(--text-muted)] tabular-nums shrink-0">
                {row.lineNo}
              </span>
              <span
                className={clsx(
                  'whitespace-pre-wrap break-all',
                  /error|exception|failed|fatal/i.test(row.text)
                    ? 'text-[var(--semantic-error)]'
                    : /warn/i.test(row.text)
                    ? 'text-[var(--semantic-warning)]'
                    : 'text-[var(--text-primary)]'
                )}
              >
                {row.text}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/* ── TRACE TREE ────────────────────────────────────────────────────────── */
export interface TraceSpanNode {
  id: string;
  name: string;
  kind: 'workflow' | 'task' | 'tool' | 'llm';
  status: string;
  latencyMs?: number;
  tokens?: number;
  metadata?: string;
  children?: TraceSpanNode[];
}

function TraceSpanRow({
  node,
  depth,
  maxLatency,
}: {
  node: TraceSpanNode;
  depth: number;
  maxLatency: number;
}) {
  const [expanded, setExpanded] = useState(true);
  const hasChildren = Boolean(node.children?.length);
  const widthPct = Math.max(4, Math.min(100, ((node.latencyMs || 10) / Math.max(1, maxLatency)) * 100));
  const barTone =
    node.kind === 'tool'
      ? 'bg-[var(--semantic-info)]'
      : node.kind === 'llm'
      ? 'bg-[var(--accent-primary)]'
      : node.status.toUpperCase() === 'FAILED'
      ? 'bg-[var(--semantic-error)]'
      : 'bg-[var(--semantic-success)]';

  return (
    <div>
      <div
        className="flex items-center gap-3 py-2 px-3 hover:bg-[var(--bg-elevated)] rounded-[7px] transition-colors text-[12px]"
        style={{ paddingLeft: `${12 + depth * 18}px` }}
      >
        {hasChildren ? (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-label={expanded ? 'Collapse span' : 'Expand span'}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          </button>
        ) : (
          <span className="w-3.5 shrink-0" />
        )}

        <span className="font-mono text-[10px] uppercase px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-secondary)] text-[var(--text-muted)] shrink-0">
          {node.kind}
        </span>

        <span className="font-medium text-[var(--text-primary)] truncate flex-1 min-w-[140px]">
          {node.name}
        </span>

        <div className="hidden sm:flex items-center gap-2 w-36 shrink-0">
          <div className="h-1.5 flex-1 rounded-full bg-[var(--bg-secondary)] overflow-hidden">
            <div className={clsx('h-full rounded-full', barTone)} style={{ width: `${widthPct}%` }} />
          </div>
          <span className="text-[11px] font-mono text-[var(--text-secondary)] tabular-nums w-14 text-right">
            {formatDurationMs(node.latencyMs)}
          </span>
        </div>

        {node.tokens != null && (
          <span className="hidden md:inline text-[11px] font-mono text-[var(--text-muted)] tabular-nums w-20 text-right shrink-0">
            {node.tokens.toLocaleString()} tok
          </span>
        )}

        <StatusBadge status={node.status} compact />
      </div>

      {hasChildren && expanded && (
        <div>
          {node.children!.map((child) => (
            <TraceSpanRow key={child.id} node={child} depth={depth + 1} maxLatency={maxLatency} />
          ))}
        </div>
      )}
    </div>
  );
}

export function TraceTree({ root }: { root: TraceSpanNode }) {
  const maxLatency = Math.max(
    root.latencyMs || 100,
    ...(root.children || []).map((c) => c.latencyMs || 10)
  );
  return (
    <div className="rounded-[10px] border border-[var(--border-secondary)] bg-[var(--bg-card)] p-2">
      <TraceSpanRow node={root} depth={0} maxLatency={maxLatency} />
    </div>
  );
}

/* ── APPROVAL CARD ─────────────────────────────────────────────────────── */
export function ApprovalCard({
  approval,
  comment,
  onCommentChange,
  onApprove,
  onReject,
  onRequestChanges,
  disabled = false,
}: {
  approval: ApprovalRecord;
  comment: string;
  onCommentChange: (value: string) => void;
  onApprove: () => void;
  onReject: () => void;
  onRequestChanges: () => void;
  disabled?: boolean;
}) {
  const [showPayload, setShowPayload] = useState(false);
  const isPending = approval.status === 'PENDING';

  const actionConsequence =
    approval.actionType === 'CREATE_PR'
      ? 'Opens an idempotent pull request on the feature branch (never pushes directly to protected main).'
      : approval.actionType === 'DEPLOY_STAGING'
      ? 'Triggers containerized deployment to the staging environment after Dockerfile & Flyway validation.'
      : approval.actionType === 'EXECUTE_RECOVERY'
      ? 'Executes the authorized SRE remediation workflow step and records an immutable audit event.'
      : 'Resumes the suspended LangGraph execution thread from its persisted checkpoint.';

  return (
    <div className="rounded-[10px] border border-[var(--border-secondary)] bg-[var(--bg-card)] p-4 space-y-3.5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={approval.status} />
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] border border-[var(--border-primary)] bg-[var(--bg-elevated)] text-[11px] font-mono text-[var(--text-primary)]">
              <Lock className="w-3 h-3 text-[var(--semantic-warning)]" />
              {approval.actionType}
            </span>
            <StatusBadge status={approval.riskLevel} compact />
          </div>
          <p className="text-[13.5px] font-medium text-[var(--text-primary)] pt-0.5">{approval.summary}</p>
        </div>

        <div className="text-right text-[11px] font-mono text-[var(--text-muted)] space-y-0.5">
          <div className="flex items-center justify-end gap-1">
            <Wrench className="w-3 h-3" />
            <span>{approval.requestedByAgentCode || 'orchestrator'}</span>
          </div>
          <div className="flex items-center justify-end gap-1">
            <Clock className="w-3 h-3" />
            <span>{formatRelativeTime(approval.createdAt)}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[12px]">
        <div className="rounded-[8px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] p-3">
          <div className="text-[11px] font-medium text-[var(--text-muted)] mb-1">Why authorization is required</div>
          <div className="text-[var(--text-secondary)]">
            APEX AI enforces controlled autonomy. Consequential Git, deployment, and recovery operations pause execution at a durable checkpoint until RBAC review.
          </div>
        </div>
        <div className="rounded-[8px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] p-3">
          <div className="text-[11px] font-medium text-[var(--text-muted)] mb-1">Expected consequence</div>
          <div className="text-[var(--text-secondary)]">{actionConsequence}</div>
        </div>
      </div>

      {approval.diffOrPlanPayloadJson && (
        <div>
          <button
            type="button"
            onClick={() => setShowPayload((v) => !v)}
            className="text-[12px] font-medium text-[var(--accent-primary)] hover:underline cursor-pointer inline-flex items-center gap-1"
          >
            {showPayload ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            {showPayload ? 'Hide attached plan / diff evidence' : 'Inspect attached plan / diff evidence'}
          </button>
          {showPayload && (
            <div className="mt-2">
              <LogViewer content={approval.diffOrPlanPayloadJson} title="Checkpoint payload" maxHeight="max-h-56" />
            </div>
          )}
        </div>
      )}

      {isPending ? (
        <div className="pt-3 border-t border-[var(--border-secondary)] flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <input
            value={comment}
            onChange={(e) => onCommentChange(e.target.value)}
            placeholder="Reviewer decision note (persisted to immutable audit log)..."
            className="flex-1 h-8 px-3 rounded-[7px] border border-[var(--border-primary)] bg-[var(--bg-secondary)] text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="success" onClick={onApprove} disabled={disabled}>
              <CheckCircle2 className="w-3.5 h-3.5" />
              Approve
            </Button>
            <Button size="sm" variant="secondary" onClick={onRequestChanges} disabled={disabled}>
              <ShieldAlert className="w-3.5 h-3.5" />
              Request changes
            </Button>
            <Button size="sm" variant="danger" onClick={onReject} disabled={disabled}>
              <XCircle className="w-3.5 h-3.5" />
              Reject
            </Button>
          </div>
        </div>
      ) : (
        approval.decisionComment && (
          <div className="pt-2.5 border-t border-[var(--border-secondary)] text-[12px] text-[var(--text-secondary)]">
            <span className="text-[var(--text-muted)]">Decision note: </span>
            {approval.decisionComment}
          </div>
        )
      )}
    </div>
  );
}
