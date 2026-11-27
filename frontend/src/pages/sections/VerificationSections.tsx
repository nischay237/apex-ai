import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldAlert, RotateCcw, Siren, CheckCircle2 } from 'lucide-react';
import { api } from '@/api/client';
import type {
  DeploymentRecord,
  IncidentRecord,
  Project,
  SecurityFinding,
  TestExecution,
  WorkflowExecution,
} from '@/types/apex';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  SectionHeader,
  StatusBadge,
} from '@/components/ui';

interface ParsedDiffPayload {
  branch?: string;
  commitSha?: string;
  files?: Array<{ path: string }>;
  unifiedDiff?: string;
}

/* 6. CODE REVIEW */
export function CodeReviewSection() {
  const executions = useQuery({
    queryKey: ['executions'],
    queryFn: () => api.get<WorkflowExecution[]>('/api/v1/executions'),
  });
  const withDiff = (executions.data || []).filter((e) => Boolean(e.generatedDiffJson));
  const [selectedId, setSelectedId] = useState('');
  const active = withDiff.find((e) => e.id === selectedId) || withDiff[0];

  let parsedDiff: ParsedDiffPayload | null = null;
  if (active?.generatedDiffJson) {
    try {
      parsedDiff = JSON.parse(active.generatedDiffJson) as ParsedDiffPayload;
    } catch {
      parsedDiff = { unifiedDiff: active.generatedDiffJson };
    }
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Code Review"
        subtitle="Inspect real unified Git diffs, generated files, and commit hashes produced inside isolated agent workspaces."
      />
      {executions.isLoading ? (
        <LoadingState />
      ) : !withDiff.length ? (
        <EmptyState
          title="No generated code diffs available yet"
          description="Run an autonomous workflow to inspect unified diffs produced by the Software Engineering Agent."
        />
      ) : (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <select
              value={active.id}
              onChange={(e) => setSelectedId(e.target.value)}
              className="rounded-lg bg-[#F7F8FA] border border-slate-200 px-3 py-1.5 text-xs text-[#0F172A]"
            >
              {withDiff.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.userRequest.slice(0, 75)} ({e.status})
                </option>
              ))}
            </select>
            {parsedDiff?.branch && (
              <span className="text-xs font-mono text-indigo-700 font-medium">
                branch: {parsedDiff.branch} · commit: {parsedDiff.commitSha}
              </span>
            )}
          </div>
          {parsedDiff?.files && (
            <div className="flex flex-wrap gap-1.5">
              {parsedDiff.files.map((f) => (
                <span key={f.path} className="px-2 py-1 rounded-md bg-[#F7F8FA] border border-slate-200 text-[11px] font-mono text-slate-700">
                  {f.path}
                </span>
              ))}
            </div>
          )}
          <pre className="max-h-[480px] overflow-auto rounded-xl bg-[#0F172A] border border-slate-800 p-4 text-xs font-mono leading-relaxed text-emerald-300">
            {parsedDiff?.unifiedDiff || 'Diff payload empty'}
          </pre>
        </Card>
      )}
    </div>
  );
}

/* 7. TEST RESULTS */
export function TestResultsSection() {
  const tests = useQuery({
    queryKey: ['tests'],
    queryFn: () => api.get<TestExecution[]>('/api/v1/tests'),
    refetchInterval: 8000,
  });

  if (tests.isLoading) return <LoadingState />;
  if (tests.isError) return <ErrorState message={(tests.error as Error).message} />;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Test Results"
        subtitle="Isolated sandbox unit and integration test runs with pass/fail counts, coverage telemetry, and failure diagnostics."
      />
      {!tests.data?.length ? (
        <EmptyState title="No test executions recorded" description="Test runs emitted by the QA & Testing Agent will appear here." />
      ) : (
        <div className="space-y-3">
          {tests.data.map((t) => (
            <Card key={t.id} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <StatusBadge status={t.status} />
                  <span className="font-mono text-xs font-semibold text-[#0F172A]">{t.suiteType}</span>
                  <span className="font-mono text-xs text-slate-500">sandbox: {t.sandboxContainerId || 'isolated'}</span>
                </div>
                <span className="text-xs font-mono text-slate-600">
                  {t.passedTests}/{t.totalTests} passed · line cov: {t.lineCoveragePct?.toFixed(1) ?? '—'}% · {t.durationMs ?? 0}ms
                </span>
              </div>
              <div className="text-[11px] font-mono text-slate-500 truncate">$ {t.commandExecuted}</div>
              {t.stdoutTail && (
                <pre className="text-[11px] font-mono bg-[#0F172A] border border-slate-800 rounded-xl p-3.5 overflow-x-auto text-slate-200">
                  {t.stdoutTail}
                </pre>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

/* 8. SECURITY CENTER */
export function SecurityCenterSection() {
  const findings = useQuery({
    queryKey: ['security-findings'],
    queryFn: () => api.get<SecurityFinding[]>('/api/v1/security/findings'),
    refetchInterval: 8000,
  });
  const [severityFilter, setSeverityFilter] = useState('ALL');

  if (findings.isLoading) return <LoadingState />;
  if (findings.isError) return <ErrorState message={(findings.error as Error).message} />;

  const filtered = (findings.data || []).filter(
    (f) => severityFilter === 'ALL' || f.severity.toUpperCase() === severityFilter
  );

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Security Center"
        subtitle="Deterministic scanner findings across Semgrep, Bandit, Gitleaks, Trivy/OSV, and Prompt-Injection Guards."
        action={
          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="rounded-lg bg-white border border-slate-300 px-3 py-1.5 text-xs text-[#0F172A]"
          >
            <option value="ALL">All Severities</option>
            <option value="CRITICAL">CRITICAL</option>
            <option value="HIGH">HIGH</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="LOW">LOW</option>
          </select>
        }
      />
      {!filtered.length ? (
        <EmptyState
          title="Zero security findings matching filter"
          description="All scanned changesets are currently clean or no security scan has run yet."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((f) => (
            <Card key={f.id} className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-rose-600" />
                  <StatusBadge status={f.severity} />
                  <span className="font-mono text-xs text-indigo-700 font-medium">{f.scanner} · {f.ruleId}</span>
                  <span className="text-sm font-semibold text-[#0F172A]">{f.title}</span>
                </div>
                <StatusBadge status={f.status} />
              </div>
              {f.filePath && (
                <div className="text-xs font-mono text-slate-500">
                  {f.filePath}{f.lineNumber ? `:${f.lineNumber}` : ''}
                </div>
              )}
              {f.description && <p className="text-xs text-slate-600">{f.description}</p>}
              {f.remediation && <p className="text-xs text-emerald-800 font-medium">Remediation: {f.remediation}</p>}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

/* 9. DEPLOYMENT CENTER */
export function DeploymentCenterSection() {
  const deployments = useQuery({
    queryKey: ['deployments'],
    queryFn: () => api.get<DeploymentRecord[]>('/api/v1/deployments'),
    refetchInterval: 8000,
  });

  if (deployments.isLoading) return <LoadingState />;
  if (deployments.isError) return <ErrorState message={(deployments.error as Error).message} />;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Deployment Center"
        subtitle="Approval-gated staging builds, PR links, health verification, and controlled rollback history."
      />
      {!deployments.data?.length ? (
        <EmptyState title="No deployments recorded" description="Staging deployments triggered after human approval will appear here." />
      ) : (
        <div className="space-y-3">
          {deployments.data.map((d) => (
            <Card key={d.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <StatusBadge status={d.status} />
                  <span className="font-mono text-xs text-indigo-700 font-medium">{d.environment}</span>
                  <span className="font-mono text-sm font-semibold text-[#0F172A]">{d.imageTag}</span>
                </div>
                <div className="text-xs font-mono text-slate-500">
                  commit: {d.commitSha || '—'} · deployed by: {d.deployedBy || 'devops-agent'}
                  {d.prUrl && (
                    <> · <a href={d.prUrl} target="_blank" rel="noreferrer" className="text-emerald-700 font-semibold hover:underline">PR #{d.prNumber}</a></>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-500 font-mono">
                <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
                <span>Rollback requires ADMIN approval</span>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

/* 10. INCIDENT MANAGEMENT */
export function IncidentManagementSection() {
  const qc = useQueryClient();
  const projects = useQuery({ queryKey: ['projects'], queryFn: () => api.get<Project[]>('/api/v1/projects') });
  const incidents = useQuery({
    queryKey: ['incidents'],
    queryFn: () => api.get<IncidentRecord[]>('/api/v1/incidents'),
    refetchInterval: 8000,
  });

  const [title, setTitle] = useState('');
  const [severity, setSeverity] = useState('SEV2');

  const createInc = useMutation({
    mutationFn: () =>
      api.post('/api/v1/incidents', {
        projectId: projects.data?.[0]?.id,
        severity,
        title,
        description: 'Reported from APEX AI Incident Management console.',
      }),
    onSuccess: () => {
      setTitle('');
      qc.invalidateQueries({ queryKey: ['incidents'] });
    },
  });

  const investigate = useMutation({
    mutationFn: (id: string) => api.post(`/api/v1/incidents/${id}/investigate`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['incidents'] }),
  });

  const resolve = useMutation({
    mutationFn: (id: string) => api.post(`/api/v1/incidents/${id}/resolve`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['incidents'] }),
  });

  if (incidents.isLoading) return <LoadingState />;
  if (incidents.isError) return <ErrorState message={(incidents.error as Error).message} />;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Incident Management (SRE Agent)"
        subtitle="Detect anomalies, correlate failures with recent deployments, retrieve runbooks via RAG, and authorize recovery."
      />
      <Card className="grid grid-cols-1 sm:grid-cols-5 gap-3">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Report staging/production incident (e.g., High HikariCP pool latency)"
          className="sm:col-span-3 rounded-lg bg-[#F7F8FA] border border-slate-200 px-3 py-2 text-xs text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
        />
        <select value={severity} onChange={(e) => setSeverity(e.target.value)} className="rounded-lg bg-[#F7F8FA] border border-slate-200 px-3 py-2 text-xs text-[#0F172A]">
          <option value="SEV1">SEV1</option>
          <option value="SEV2">SEV2</option>
          <option value="SEV3">SEV3</option>
        </select>
        <Button onClick={() => createInc.mutate()} disabled={!title.trim() || !projects.data?.length}>
          <Siren className="w-3.5 h-3.5" /> Report Incident
        </Button>
      </Card>

      {!incidents.data?.length ? (
        <EmptyState title="No incidents reported" description="Healthy operations — SRE anomaly investigations will populate here." />
      ) : (
        <div className="space-y-3">
          {incidents.data.map((inc) => (
            <Card key={inc.id} className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <StatusBadge status={inc.severity} />
                  <StatusBadge status={inc.status} />
                  <span className="text-sm font-semibold text-[#0F172A]">{inc.title}</span>
                </div>
                <div className="flex gap-2">
                  {inc.status !== 'RESOLVED' && (
                    <>
                      <Button size="sm" variant="secondary" onClick={() => investigate.mutate(inc.id)}>
                        Run SRE Investigation
                      </Button>
                      <Button size="sm" variant="success" onClick={() => resolve.mutate(inc.id)}>
                        <CheckCircle2 className="w-3.5 h-3.5" /> Resolve
                      </Button>
                    </>
                  )}
                </div>
              </div>
              {inc.rootCauseHypothesis && (
                <p className="text-xs text-slate-600">Root Cause Hypothesis: {inc.rootCauseHypothesis}</p>
              )}
              {inc.matchedRunbookRefsJson && (
                <div className="text-[11px] font-mono text-teal-700 font-medium">Runbooks: {inc.matchedRunbookRefsJson}</div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
