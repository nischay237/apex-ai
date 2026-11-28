import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ExternalLink, FileCode2, GitBranch, ShieldAlert, XCircle } from 'lucide-react';
import { api } from '@/api/client';
import { useUiStore } from '@/stores/uiStore';
import type {
  ApprovalRecord,
  DeploymentRecord,
  SecurityFinding,
  TestExecution,
  WorkflowExecution,
} from '@/types/apex';
import {
  Button,
  Card,
  ConfirmationDialog,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  PageHeader,
  Select,
  StatusBadge,
} from '@/components/ui';
import { CodeDiff } from '@/components/code/CodeDiff';
import { parseJsonSafe } from '@/utils/formatters';

interface ParsedDiff {
  branch?: string;
  commitSha?: string;
  files?: Array<{ path: string }>;
  unifiedDiff?: string;
}

export function CodeReviewPage() {
  const qc = useQueryClient();
  const { setActiveRoute, pushToast } = useUiStore();

  const executions = useQuery({ queryKey: ['executions'], queryFn: () => api.get<WorkflowExecution[]>('/api/v1/executions') });
  const tests = useQuery({ queryKey: ['tests'], queryFn: () => api.get<TestExecution[]>('/api/v1/tests') });
  const findings = useQuery({ queryKey: ['security-findings'], queryFn: () => api.get<SecurityFinding[]>('/api/v1/security/findings') });
  const approvals = useQuery({ queryKey: ['approvals'], queryFn: () => api.get<ApprovalRecord[]>('/api/v1/approvals') });
  const deployments = useQuery({ queryKey: ['deployments'], queryFn: () => api.get<DeploymentRecord[]>('/api/v1/deployments') });

  const withDiff = useMemo(() => (executions.data || []).filter((e) => Boolean(e.generatedDiffJson)), [executions.data]);
  const [selectedExecId, setSelectedExecId] = useState('');
  const [confirmDecision, setConfirmDecision] = useState<'APPROVED' | 'REJECTED' | null>(null);

  const active = withDiff.find((e) => e.id === selectedExecId) || withDiff[0] || null;
  const parsed = active
    ? parseJsonSafe<ParsedDiff>(active.generatedDiffJson, { unifiedDiff: active.generatedDiffJson })
    : null;

  const relatedTests = (tests.data || []).filter((t) => active && t.executionId === active.id);
  const relatedFindings = (findings.data || []).filter((f) => active && f.executionId === active.id);
  const relatedApproval = (approvals.data || []).find((a) => active && a.executionId === active.id && a.status === 'PENDING') || null;
  const relatedPr = (deployments.data || []).find((d) => active && d.executionId === active.id && d.prUrl) || null;

  const decideMutation = useMutation({
    mutationFn: (decision: 'APPROVED' | 'REJECTED') =>
      api.post(`/api/v1/approvals/${relatedApproval!.id}/decision`, {
        decision,
        comment: `${decision} from Code Review inspector`,
      }),
    onSuccess: (_, decision) => {
      void qc.invalidateQueries({ queryKey: ['approvals'] });
      void qc.invalidateQueries({ queryKey: ['executions'] });
      setConfirmDecision(null);
      pushToast({ tone: decision === 'APPROVED' ? 'success' : 'warning', title: `Review ${decision.toLowerCase()}` });
    },
    onError: (err) => {
      pushToast({ tone: 'error', title: 'Decision failed', description: err instanceof Error ? err.message : String(err) });
    },
  });

  if (executions.isLoading) return <LoadingSkeleton rows={4} />;
  if (executions.isError) return <ErrorState message={(executions.error as Error).message} onRetry={() => void executions.refetch()} />;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Code Reviews"
        subtitle="Inspect unified and split Git diffs, linked sandbox test runs, deterministic security findings, and real approval gates."
        action={
          withDiff.length > 0 && active && (
            <Select value={active.id} onChange={(e) => setSelectedExecId(e.target.value)} className="w-72 h-8 text-[12px]">
              {withDiff.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.userRequest.slice(0, 56)} ({e.status})
                </option>
              ))}
            </Select>
          )
        }
      />

      {!active ? (
        <EmptyState
          title="No generated diffs available for review"
          description="Execute an engineering workflow to inspect generated patches, independent review findings, and pull request authorization."
          action={
            <Button size="sm" onClick={() => setActiveRoute('executions')}>
              Open Execution Monitor
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {/* PR & Branch Comparison Header */}
          <Card className="flex flex-wrap items-center justify-between gap-4" padding="md">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-[12px] font-mono text-[var(--text-muted)]">
                <GitBranch className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                <span className="text-[var(--text-primary)]">{parsed?.branch || 'feature/apex-patch'}</span>
                <span>→</span>
                <span>main</span>
                {parsed?.commitSha && <span>· {parsed.commitSha.slice(0, 8)}</span>}
              </div>
              <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">{active.userRequest}</h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {relatedPr?.prUrl && (
                <a
                  href={relatedPr.prUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="h-8 px-3 rounded-[7px] border border-[var(--border-primary)] bg-[var(--bg-elevated)] text-[12px] text-[var(--text-primary)] inline-flex items-center gap-1.5 hover:border-[var(--accent-primary)]"
                >
                  Open PR #{relatedPr.prNumber} <ExternalLink className="w-3 h-3" />
                </a>
              )}
              {relatedApproval ? (
                <>
                  <Button size="sm" variant="success" onClick={() => setConfirmDecision('APPROVED')}>
                    <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => setConfirmDecision('REJECTED')}>
                    <XCircle className="w-3.5 h-3.5" /> Request Changes
                  </Button>
                </>
              ) : (
                <StatusBadge status={active.status} />
              )}
            </div>
          </Card>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            {/* Left: Changed Files & Verification Summary */}
            <div className="xl:col-span-3 space-y-4">
              <Card padding="sm" className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Changed Files ({parsed?.files?.length || 0})
                </div>
                {parsed?.files?.length ? (
                  <div className="space-y-1">
                    {parsed.files.map((f) => (
                      <div key={f.path} className="flex items-center gap-1.5 text-[11.5px] font-mono text-[var(--text-secondary)] truncate">
                        <FileCode2 className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                        <span className="truncate">{f.path}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-[12px] text-[var(--text-muted)]">Unified patch attached.</div>
                )}
              </Card>

              <Card padding="sm" className="space-y-2.5 text-[12px]">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Linked Verification
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[var(--text-secondary)]">Sandbox Tests</span>
                  <StatusBadge status={relatedTests[0]?.status || 'NOT_EXECUTED'} compact />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[var(--text-secondary)]">Security Findings</span>
                  <span className="font-mono tabular-nums text-[var(--text-primary)]">{relatedFindings.length}</span>
                </div>
                {relatedFindings.slice(0, 3).map((f) => (
                  <div key={f.id} className="p-2 rounded-[7px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] space-y-1">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--semantic-error)]">
                      <ShieldAlert className="w-3 h-3 shrink-0" />
                      <span className="truncate">{f.title}</span>
                    </div>
                    <div className="text-[10.5px] font-mono text-[var(--text-muted)]">
                      {f.scanner} · {f.ruleId}
                    </div>
                  </div>
                ))}
              </Card>
            </div>

            {/* Right: GitHub-style Split / Unified Diff */}
            <div className="xl:col-span-9">
              <CodeDiff diff={parsed?.unifiedDiff || 'No diff content recorded.'} fileName={parsed?.files?.[0]?.path} />
            </div>
          </div>
        </div>
      )}

      <ConfirmationDialog
        open={Boolean(confirmDecision)}
        onClose={() => setConfirmDecision(null)}
        onConfirm={() => confirmDecision && decideMutation.mutate(confirmDecision)}
        title={confirmDecision === 'APPROVED' ? 'Approve pull request gate?' : 'Request changes and halt gate?'}
        description={
          confirmDecision === 'APPROVED'
            ? 'Resumes the suspended LangGraph checkpoint to open the guarded GitHub Pull Request.'
            : 'Rejects the pending checkpoint and records your decision in the immutable audit trail.'
        }
        tone={confirmDecision === 'APPROVED' ? 'success' : 'danger'}
        confirmLabel={confirmDecision === 'APPROVED' ? 'Approve & Resume' : 'Request Changes'}
        loading={decideMutation.isPending}
      />
    </div>
  );
}
