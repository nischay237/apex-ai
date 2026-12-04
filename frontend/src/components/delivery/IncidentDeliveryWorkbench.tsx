import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  FlaskConical,
  GitBranch,
  Layers,
  Rocket,
  Search,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { api } from '@/api/client';
import { RbacGuard } from '@/components/RbacGuard';
import { Button, StatusBadge, Textarea } from '@/components/ui';
import { useUiStore } from '@/stores/uiStore';
import type { IncidentDetail, IncidentRecord } from '@/types/apex';

function parseJson<T = Record<string, unknown>>(raw?: string): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

type StageTab = 'rca' | 'impact' | 'fix' | 'verify' | 'safety' | 'release';

export function IncidentDeliveryWorkbench({
  incident,
  onUpdated,
}: {
  incident: IncidentRecord;
  onUpdated: (detail: IncidentDetail) => void;
}) {
  const qc = useQueryClient();
  const { pushToast } = useUiStore();
  const [tab, setTab] = useState<StageTab>('rca');
  const [migrationSql, setMigrationSql] = useState('');
  const [useSamplePerf, setUseSamplePerf] = useState(false);

  const rca = parseJson<Record<string, unknown>>(incident.rcaAnalysisJson);
  const impact = parseJson<Record<string, unknown>>(incident.impactAnalysisJson);
  const fix = parseJson<Record<string, unknown>>(incident.fixProposalJson);
  const verify = parseJson<Record<string, unknown>>(incident.verificationReportJson);
  const safety = parseJson<Record<string, unknown>>(incident.safetyReportJson);
  const release = parseJson<Record<string, unknown>>(incident.releasePlanJson);

  const handleSuccess = (detail: IncidentDetail, msg: string) => {
    void qc.invalidateQueries({ queryKey: ['incidents'] });
    void qc.invalidateQueries({ queryKey: ['incident-detail', incident.id] });
    onUpdated(detail);
    pushToast({ tone: 'info', title: msg });
  };

  const handleError = (err: unknown, title: string) => {
    pushToast({ tone: 'error', title, description: err instanceof Error ? err.message : String(err) });
  };

  const diagnoseMut = useMutation({
    mutationFn: () => api.post<IncidentDetail>(`/api/v1/incidents/${incident.id}/diagnose`),
    onSuccess: (d) => handleSuccess(d, 'AI Root Cause Analysis completed'),
    onError: (e) => handleError(e, 'RCA failed'),
  });

  const impactMut = useMutation({
    mutationFn: () => api.post<IncidentDetail>(`/api/v1/incidents/${incident.id}/impact`, {}),
    onSuccess: (d) => handleSuccess(d, 'Change impact simulated'),
    onError: (e) => handleError(e, 'Impact simulation failed'),
  });

  const fixMut = useMutation({
    mutationFn: () => api.post<IncidentDetail>(`/api/v1/incidents/${incident.id}/fix-proposal`),
    onSuccess: (d) => handleSuccess(d, 'Safe fix proposal generated (main protected)'),
    onError: (e) => handleError(e, 'Fix proposal failed'),
  });

  const verifyMut = useMutation({
    mutationFn: () =>
      api.post<IncidentDetail>(`/api/v1/incidents/${incident.id}/verify`, { simulateFirstFailure: true }),
    onSuccess: (d) => handleSuccess(d, 'Automated verification finished'),
    onError: (e) => handleError(e, 'Verification failed'),
  });

  const safetyMut = useMutation({
    mutationFn: () =>
      api.post<IncidentDetail>(`/api/v1/incidents/${incident.id}/safety`, {
        migrationSql: migrationSql.trim() || undefined,
        useSampleDemo: useSamplePerf,
      }),
    onSuccess: (d) => handleSuccess(d, 'Performance & DB safety check finished'),
    onError: (e) => handleError(e, 'Safety analysis failed'),
  });

  const releasePlanMut = useMutation({
    mutationFn: () => api.post<IncidentDetail>(`/api/v1/incidents/${incident.id}/release-plan`),
    onSuccess: (d) => handleSuccess(d, 'Release & rollback plan prepared'),
    onError: (e) => handleError(e, 'Release plan failed'),
  });

  const approveMut = useMutation({
    mutationFn: (approved: boolean) =>
      api.post<IncidentDetail>(`/api/v1/incidents/${incident.id}/release/approve`, {
        approved,
        comment: approved ? 'Approved via APEX Delivery Command Center' : 'Rejected via APEX Delivery Command Center',
      }),
    onSuccess: (d, approved) => handleSuccess(d, approved ? 'Release approved' : 'Release rejected'),
    onError: (e) => handleError(e, 'Approval decision blocked'),
  });

  const executeMut = useMutation({
    mutationFn: () =>
      api.post<IncidentDetail>(`/api/v1/incidents/${incident.id}/release/execute`, { environment: 'STAGING' }),
    onSuccess: (d) => handleSuccess(d, 'Staging release execution evaluated'),
    onError: (e) => handleError(e, 'Release execution blocked'),
  });

  const stageBadges: { id: StageTab; label: string; icon: React.ComponentType<{ className?: string }>; status: string }[] = [
    { id: 'rca', label: '2. Diagnose', icon: Search, status: String(rca?.status || 'PENDING') },
    { id: 'impact', label: '3. Impact', icon: Layers, status: String(impact?.status || 'PENDING') },
    { id: 'fix', label: '4. Fix', icon: GitBranch, status: String(fix?.status || 'PENDING') },
    { id: 'verify', label: '5. Test', icon: FlaskConical, status: String(verify?.status || 'PENDING') },
    { id: 'safety', label: '6. Safety', icon: ShieldAlert, status: String(safety?.status || 'PENDING') },
    { id: 'release', label: '7. Release', icon: Rocket, status: String(release?.status || 'PENDING') },
  ];

  const patches = Array.isArray(fix?.patches) ? (fix.patches as Array<Record<string, unknown>>) : [];
  const hypotheses = Array.isArray(rca?.hypotheses) ? (rca.hypotheses as Array<Record<string, unknown>>) : [];
  const confirmedFacts = Array.isArray(rca?.confirmed_facts) ? (rca.confirmed_facts as Array<Record<string, string>>) : [];
  const missingEvidence = Array.isArray(rca?.missing_evidence) ? (rca.missing_evidence as string[]) : [];
  const attempts = Array.isArray(verify?.attempts) ? (verify.attempts as Array<Record<string, unknown>>) : [];
  const dbSafety = (safety?.database_safety as Record<string, unknown> | undefined) || undefined;
  const dbWarnings = Array.isArray(dbSafety?.warnings) ? (dbSafety.warnings as Array<Record<string, unknown>>) : [];
  const rollbackConditions = Array.isArray(release?.rollbackConditions) ? (release.rollbackConditions as string[]) : [];

  return (
    <div className="rounded-[10px] border border-[var(--border-primary)] bg-[var(--bg-secondary)] p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-primary)]">
            Autonomous Delivery &amp; Reliability Command Center
          </div>
          <div className="text-[11px] font-mono text-[var(--text-muted)]">
            DETECT → DIAGNOSE → PLAN → FIX → TEST → APPROVE → RELEASE → MONITOR → RECOVER
          </div>
        </div>
      </div>

      {/* Stage Switcher */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5" role="tablist" aria-label="Delivery lifecycle stages">
        {stageBadges.map((s) => {
          const Icon = s.icon;
          const active = tab === s.id;
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(s.id)}
              className={`px-2.5 py-2 rounded-[7px] border text-left transition-colors cursor-pointer ${
                active
                  ? 'border-[var(--accent-primary)] bg-[var(--bg-primary)] text-[var(--text-primary)]'
                  : 'border-[var(--border-secondary)] bg-[var(--bg-tertiary)]/50 text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <div className="flex items-center justify-between gap-1 text-[11px] font-medium">
                <span className="inline-flex items-center gap-1.5">
                  <Icon className="w-3 h-3" /> {s.label}
                </span>
              </div>
              <div className="mt-1">
                <StatusBadge status={s.status} compact />
              </div>
            </button>
          );
        })}
      </div>

      {/* PHASE 2: RCA */}
      {tab === 'rca' && (
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-medium text-[var(--text-primary)]">Evidence-Based Root Cause Analysis</span>
            <RbacGuard minRole="ENGINEER">
              <Button size="xs" onClick={() => diagnoseMut.mutate()} disabled={diagnoseMut.isPending}>
                {diagnoseMut.isPending ? 'Analyzing...' : 'Run RCA'}
              </Button>
            </RbacGuard>
          </div>
          {!rca ? (
            <p className="text-[12px] text-[var(--text-muted)]">
              Run RCA to separate confirmed facts from ranked hypotheses without fabricating logs or metrics.
            </p>
          ) : (
            <div className="space-y-2 text-[12px]">
              {missingEvidence.length > 0 && (
                <div className="rounded border border-[var(--semantic-warning-border)] bg-[var(--semantic-warning-soft)] p-2.5">
                  <div className="font-semibold text-[11px] text-[var(--semantic-warning)]">More Information Requested</div>
                  <ul className="list-disc pl-4 mt-1 space-y-0.5 text-[var(--text-primary)]">
                    {missingEvidence.map((m) => <li key={m}>{m}</li>)}
                  </ul>
                </div>
              )}
              <div className="rounded border border-[var(--border-secondary)] bg-[var(--bg-primary)] p-2.5 space-y-1">
                <div className="text-[10.5px] font-mono uppercase text-[var(--semantic-info)]">Confirmed Facts ({confirmedFacts.length})</div>
                {confirmedFacts.map((f, i) => (
                  <div key={i} className="text-[11.5px] font-mono text-[var(--text-secondary)]">
                    [{f.type}] {f.detail}
                  </div>
                ))}
              </div>
              {hypotheses.map((h, i) => (
                <div key={i} className="rounded border border-[var(--border-secondary)] bg-[var(--bg-primary)] p-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[var(--text-primary)]">Hypothesis #{String(h.rank || i + 1)}</span>
                    <span className="font-mono text-[11px] text-[var(--semantic-success)]">
                      Confidence: {Math.round(Number(h.confidence || 0) * 100)}%
                    </span>
                  </div>
                  <p className="text-[var(--text-secondary)]">{String(h.cause || '')}</p>
                  {Array.isArray(h.file_references) && h.file_references.length > 0 && (
                    <div className="text-[11px] font-mono text-[var(--text-muted)]">
                      Files: {(h.file_references as string[]).join(', ')}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* PHASE 3: IMPACT */}
      {tab === 'impact' && (
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-medium text-[var(--text-primary)]">AST Change Impact Simulator</span>
            <RbacGuard minRole="ENGINEER">
              <Button size="xs" onClick={() => impactMut.mutate()} disabled={impactMut.isPending}>
                {impactMut.isPending ? 'Simulating...' : 'Simulate Impact'}
              </Button>
            </RbacGuard>
          </div>
          {!impact ? (
            <p className="text-[12px] text-[var(--text-muted)]">
              Reuses the AST Repository Intelligence Graph to estimate blast radius, breaking changes, and recommended tests.
            </p>
          ) : (
            <div className="rounded border border-[var(--border-secondary)] bg-[var(--bg-primary)] p-3 space-y-2 text-[12px]">
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-muted)]">Blast Radius</span>
                <StatusBadge status={String(impact.blast_radius || 'MEDIUM')} compact />
              </div>
              {Array.isArray(impact.blast_radius_reasons) && (
                <div className="text-[11.5px] text-[var(--text-secondary)]">
                  {(impact.blast_radius_reasons as string[]).join(' ')}
                </div>
              )}
              {Array.isArray(impact.affected_modules) && (
                <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                  Modules: {(impact.affected_modules as string[]).join(', ')}
                </div>
              )}
              {Array.isArray(impact.recommended_tests) && (
                <div className="text-[11px] font-mono text-[var(--semantic-info)]">
                  Recommended Tests: {(impact.recommended_tests as string[]).join(' · ')}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* PHASE 4: SAFE FIX GENERATOR */}
      {tab === 'fix' && (
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-medium text-[var(--text-primary)]">Safe AI Fix Generator (Main Protected)</span>
            <RbacGuard minRole="ENGINEER">
              <Button size="xs" onClick={() => fixMut.mutate()} disabled={fixMut.isPending}>
                {fixMut.isPending ? 'Generating...' : 'Generate Fix Proposal'}
              </Button>
            </RbacGuard>
          </div>
          {!fix ? (
            <p className="text-[12px] text-[var(--text-muted)]">
              Generates a focused patch on an isolated feature branch with before/after diffs and security scan verification.
            </p>
          ) : (
            <div className="space-y-2 text-[12px]">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[var(--text-secondary)]">
                <span>Branch: {String(fix.branch || '')} (main blocked)</span>
                <StatusBadge status={String(fix.status || 'WAITING_FOR_APPROVAL')} compact />
              </div>
              {patches.map((p, i) => (
                <div key={i} className="rounded border border-[var(--border-secondary)] bg-[var(--bg-primary)] p-2.5 space-y-1.5">
                  <div className="font-mono text-[11px] text-[var(--text-primary)]">{String(p.file_path || '')}</div>
                  <p className="text-[11.5px] text-[var(--text-secondary)]">{String(p.rationale || '')}</p>
                  <pre className="rounded bg-[var(--bg-secondary)] border border-[var(--border-secondary)] p-2 text-[11px] font-mono text-[var(--text-primary)] overflow-x-auto whitespace-pre-wrap">
                    {String(p.unified_diff || '')}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* PHASE 5: AUTOMATED VERIFICATION */}
      {tab === 'verify' && (
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-medium text-[var(--text-primary)]">Automated Verification &amp; Test Integrity</span>
            <RbacGuard minRole="ENGINEER">
              <Button size="xs" onClick={() => verifyMut.mutate()} disabled={verifyMut.isPending}>
                {verifyMut.isPending ? 'Running...' : 'Run Verification'}
              </Button>
            </RbacGuard>
          </div>
          {!verify ? (
            <p className="text-[12px] text-[var(--text-muted)]">
              Runs bounded test verification (max 2 attempts) and blocks any patch that skips, disables, or weakens tests.
            </p>
          ) : (
            <div className="rounded border border-[var(--border-secondary)] bg-[var(--bg-primary)] p-3 space-y-2 text-[12px]">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11.5px]">
                  Attempts: {String(verify.attempts_used)} / {String(verify.max_attempts)} · Integrity:{' '}
                  {verify.test_integrity_passed ? 'PASSED' : 'BLOCKED'}
                </span>
                <StatusBadge status={String(verify.status || 'SUCCESS')} compact />
              </div>
              {attempts.map((a, i) => (
                <div key={i} className="text-[11.5px] font-mono border-t border-[var(--border-secondary)] pt-1.5">
                  <div>
                    Attempt #{String(a.attempt)}: {String(a.status)} (exit={String(a.exit_code)}) · {String(a.command)}
                  </div>
                  {typeof a.failure_explanation === 'string' && (
                    <div className="text-[var(--semantic-warning)]">{a.failure_explanation}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* PHASE 6: PERFORMANCE & DB SAFETY */}
      {tab === 'safety' && (
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-medium text-[var(--text-primary)]">Performance &amp; Database Safety</span>
            <RbacGuard minRole="ENGINEER">
              <Button size="xs" onClick={() => safetyMut.mutate()} disabled={safetyMut.isPending}>
                {safetyMut.isPending ? 'Checking...' : 'Run Safety Check'}
              </Button>
            </RbacGuard>
          </div>
          <Textarea
            rows={2}
            value={migrationSql}
            onChange={(e) => setMigrationSql(e.target.value)}
            placeholder="Optional Flyway SQL migration to scan for DROP/ALTER locks & missing rollback plans..."
          />
          <label className="flex items-center gap-2 text-[11.5px] text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={useSamplePerf}
              onChange={(e) => setUseSamplePerf(e.target.checked)}
            />
            Use clearly labelled SAMPLE demo latency metrics (leave unchecked to show honest NOT_CONFIGURED)
          </label>
          {safety && (
            <div className="rounded border border-[var(--border-secondary)] bg-[var(--bg-primary)] p-3 space-y-2 text-[12px]">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11.5px]">
                  Benchmarks: {String(safety.benchmark_status || 'NOT_CONFIGURED')}
                  {safety.sample_data ? ' (SAMPLE DEMO)' : ''}
                </span>
                <StatusBadge status={String(safety.status || 'NOT_CONFIGURED')} compact />
              </div>
              {dbWarnings.length > 0 && (
                <ul className="space-y-1 text-[11.5px] font-mono">
                  {dbWarnings.map((w, i) => (
                    <li key={i} className="text-[var(--semantic-warning)]">
                      [{String(w.severity)}] {String(w.message)}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {/* PHASE 7: APPROVAL-BASED RELEASE & RECOVERY */}
      {tab === 'release' && (
        <div className="space-y-2.5 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px] font-medium text-[var(--text-primary)]">Approval-Based Release &amp; Recovery</span>
            <RbacGuard minRole="ENGINEER">
              <Button size="xs" variant="secondary" onClick={() => releasePlanMut.mutate()} disabled={releasePlanMut.isPending}>
                Prepare Release Plan
              </Button>
            </RbacGuard>
          </div>
          {!release ? (
            <p className="text-[12px] text-[var(--text-muted)]">
              Prepares a deployment &amp; rollback plan gated by explicit human approval. Missing cluster credentials report NOT_CONFIGURED.
            </p>
          ) : (
            <div className="rounded border border-[var(--border-secondary)] bg-[var(--bg-primary)] p-3 space-y-2.5 text-[12px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[11.5px]">
                  Approval: {String(release.approvalStatus || 'WAITING_FOR_APPROVAL')} · GitHub:{' '}
                  {String(release.githubIntegrationStatus || 'NOT_CONFIGURED')}
                </span>
                <StatusBadge status={String(release.status || 'WAITING_FOR_APPROVAL')} compact />
              </div>
              {rollbackConditions.length > 0 && (
                <div className="text-[11.5px] text-[var(--text-secondary)]">
                  <div className="font-semibold text-[var(--text-primary)] mb-0.5">Rollback Conditions:</div>
                  <ul className="list-disc pl-4 space-y-0.5">
                    {rollbackConditions.map((c) => <li key={c}>{c}</li>)}
                  </ul>
                </div>
              )}
              {typeof release.executionMessage === 'string' && (
                <div className="font-mono text-[11.5px] text-[var(--semantic-warning)]">
                  {release.executionMessage}
                </div>
              )}
              <div className="flex flex-wrap gap-2 pt-1">
                <RbacGuard minRole="REVIEWER">
                  <Button
                    size="xs"
                    variant="success"
                    onClick={() => approveMut.mutate(true)}
                    disabled={approveMut.isPending || release.approvalStatus === 'APPROVED' || release.status === 'BLOCKED'}
                  >
                    <CheckCircle2 className="w-3 h-3" /> Approve Release
                  </Button>
                  <Button
                    size="xs"
                    variant="danger"
                    onClick={() => approveMut.mutate(false)}
                    disabled={approveMut.isPending || release.approvalStatus === 'REJECTED'}
                  >
                    <XCircle className="w-3 h-3" /> Reject
                  </Button>
                </RbacGuard>
                <RbacGuard minRole="ADMIN">
                  <Button
                    size="xs"
                    onClick={() => executeMut.mutate()}
                    disabled={executeMut.isPending || release.approvalStatus !== 'APPROVED'}
                  >
                    <Rocket className="w-3 h-3" /> Execute Staging Release
                  </Button>
                </RbacGuard>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
