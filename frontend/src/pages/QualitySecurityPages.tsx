import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download } from 'lucide-react';
import { api, downloadAuthenticatedJson } from '@/api/client';
import type { EvidencePack, EvidenceStatus, EvaluationResult, SecurityFinding, TestExecution } from '@/types/apex';
import {
  Button,
  Card,
  DataTable,
  Drawer,
  EmptyState,
  ErrorState,
  FilterPanel,
  LoadingSkeleton,
  LogViewer,
  MetricCard,
  PageHeader,
  Select,
  StatusBadge,
  Tabs,
  type ColumnDef,
} from '@/components/ui';
import { formatDurationMs, formatRelativeTime, useDebouncedValue } from '@/utils/formatters';

/* ── TESTING CENTER ────────────────────────────────────────────────────── */
export function TestingCenterPage() {
  const tests = useQuery({
    queryKey: ['tests'],
    queryFn: () => api.get<TestExecution[]>('/api/v1/tests'),
    refetchInterval: 8000,
  });

  const [tab, setTab] = useState<'suites' | 'history' | 'failures' | 'regressions'>('suites');
  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search, 160);
  const [selected, setSelected] = useState<TestExecution | null>(null);

  const list = tests.data || [];
  const totals = useMemo(() => {
    const total = list.reduce((s, t) => s + t.totalTests, 0);
    const passed = list.reduce((s, t) => s + t.passedTests, 0);
    const failed = list.reduce((s, t) => s + t.failedTests, 0);
    const skipped = list.reduce((s, t) => s + t.skippedTests, 0);
    const covItems = list.filter((t) => t.lineCoveragePct != null);
    const avgCov = covItems.length
      ? covItems.reduce((s, t) => s + Number(t.lineCoveragePct), 0) / covItems.length
      : null;
    return { total, passed, failed, skipped, avgCov };
  }, [list]);

  const filtered = useMemo(() => {
    const q = debounced.trim().toLowerCase();
    return list.filter((t) => {
      if (tab === 'failures' && t.failedTests === 0 && t.status.toUpperCase() !== 'FAILED') return false;
      return !q || t.suiteType.toLowerCase().includes(q) || t.commandExecuted.toLowerCase().includes(q);
    });
  }, [list, tab, debounced]);

  const columns: ColumnDef<TestExecution>[] = [
    {
      key: 'suite',
      header: 'Suite',
      sortable: true,
      sortValue: (t) => t.suiteType,
      render: (t) => (
        <div>
          <div className="font-mono text-[12px] font-medium text-[var(--text-primary)]">{t.suiteType}</div>
          <div className="text-[11px] font-mono text-[var(--text-muted)] truncate max-w-[260px]">$ {t.commandExecuted}</div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      sortValue: (t) => t.status,
      render: (t) => <StatusBadge status={t.status} compact />,
    },
    {
      key: 'counts',
      header: 'Pass / Fail / Skip',
      align: 'right',
      render: (t) => (
        <span className="font-mono text-[12px] tabular-nums">
          <span className="text-[var(--semantic-success)]">{t.passedTests}</span> /{' '}
          <span className={t.failedTests > 0 ? 'text-[var(--semantic-error)]' : 'text-[var(--text-muted)]'}>{t.failedTests}</span> /{' '}
          <span className="text-[var(--text-muted)]">{t.skippedTests}</span>
        </span>
      ),
    },
    {
      key: 'cov',
      header: 'Line Cov',
      align: 'right',
      sortable: true,
      sortValue: (t) => t.lineCoveragePct ?? -1,
      render: (t) => (
        <span className="font-mono text-[12px] tabular-nums text-[var(--text-secondary)]">
          {t.lineCoveragePct != null ? `${t.lineCoveragePct.toFixed(1)}%` : '—'}
        </span>
      ),
    },
    {
      key: 'duration',
      header: 'Duration',
      align: 'right',
      sortable: true,
      sortValue: (t) => t.durationMs ?? 0,
      render: (t) => <span className="font-mono text-[12px] tabular-nums">{formatDurationMs(t.durationMs)}</span>,
    },
    {
      key: 'time',
      header: 'Executed',
      render: (t) => <span className="text-[12px] text-[var(--text-muted)]">{formatRelativeTime(t.createdAt)}</span>,
    },
  ];

  if (tests.isLoading) return <LoadingSkeleton rows={4} />;
  if (tests.isError) return <ErrorState message={(tests.error as Error).message} onRetry={() => void tests.refetch()} />;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Testing Center"
        subtitle="Isolated sandbox unit and integration test suites, measured line coverage, and failure trace diagnostics."
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <MetricCard label="Total Tests Executed" value={totals.total} sublabel={`${list.length} sandbox run(s)`} />
        <MetricCard label="Passed Tests" value={totals.passed} tone="success" />
        <MetricCard label="Failed Tests" value={totals.failed} sublabel={`${totals.skipped} skipped`} tone={totals.failed > 0 ? 'error' : 'neutral'} />
        <MetricCard
          label="Measured Coverage"
          value={totals.avgCov != null ? `${totals.avgCov.toFixed(1)}%` : '—'}
          sublabel={totals.avgCov != null ? 'Mean line coverage' : 'No coverage emitted yet'}
          tone="accent"
        />
      </div>

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'suites', label: 'Test Suites', count: list.length },
          { id: 'history', label: 'Execution History' },
          { id: 'failures', label: 'Failure Analysis', count: list.filter((t) => t.failedTests > 0).length },
          { id: 'regressions', label: 'Regression Reports' },
        ]}
      />

      <FilterPanel search={search} onSearchChange={setSearch} searchPlaceholder="Filter by suite or command..." />

      <DataTable
        data={filtered}
        columns={columns}
        rowKey={(t) => t.id}
        onRowClick={(t) => setSelected(t)}
        empty={
          <EmptyState
            title="No test runs matching filter"
            description="Sandbox unit and integration runs produced by the QA & Testing Agent will appear here."
          />
        }
      />

      <Drawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.suiteType} — Test Execution` : ''}
        subtitle={selected ? `sandbox: ${selected.sandboxContainerId || 'isolated'} · commit: ${selected.commitSha || '—'}` : ''}
      >
        {selected && (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <StatusBadge status={selected.status} />
              <span className="font-mono text-[12px] text-[var(--text-secondary)]">
                {selected.passedTests}/{selected.totalTests} passed · {formatDurationMs(selected.durationMs)}
              </span>
            </div>
            <div className="rounded-[8px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] p-3 font-mono text-[12px] text-[var(--text-primary)]">
              $ {selected.commandExecuted}
            </div>
            <LogViewer
              title="Sandbox stdout / stack trace"
              content={selected.stdoutTail || 'No console output captured for this run.'}
              maxHeight="max-h-[420px]"
            />
          </div>
        )}
      </Drawer>
    </div>
  );
}

/* ── SECURITY CENTER ───────────────────────────────────────────────────── */
export function SecurityCenterPage() {
  const findings = useQuery({
    queryKey: ['security-findings'],
    queryFn: () => api.get<SecurityFinding[]>('/api/v1/security/findings'),
    refetchInterval: 8000,
  });

  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search, 160);
  const [sevFilter, setSevFilter] = useState('ALL');
  const [catFilter, setCatFilter] = useState('ALL');
  const [selected, setSelected] = useState<SecurityFinding | null>(null);

  const list = findings.data || [];
  const counts = useMemo(
    () => ({
      critical: list.filter((f) => f.severity.toUpperCase() === 'CRITICAL' && f.status.toUpperCase() !== 'RESOLVED').length,
      high: list.filter((f) => f.severity.toUpperCase() === 'HIGH' && f.status.toUpperCase() !== 'RESOLVED').length,
      medium: list.filter((f) => f.severity.toUpperCase() === 'MEDIUM' && f.status.toUpperCase() !== 'RESOLVED').length,
      resolved: list.filter((f) => f.status.toUpperCase() === 'RESOLVED' || f.status.toUpperCase() === 'FIXED').length,
    }),
    [list]
  );

  const filtered = useMemo(() => {
    const q = debounced.trim().toLowerCase();
    return list.filter((f) => {
      if (sevFilter !== 'ALL' && f.severity.toUpperCase() !== sevFilter) return false;
      if (catFilter !== 'ALL' && !f.category.toUpperCase().includes(catFilter)) return false;
      return !q || f.title.toLowerCase().includes(q) || f.ruleId.toLowerCase().includes(q) || (f.filePath || '').toLowerCase().includes(q);
    });
  }, [list, debounced, sevFilter, catFilter]);

  const columns: ColumnDef<SecurityFinding>[] = [
    {
      key: 'sev',
      header: 'Severity',
      sortable: true,
      sortValue: (f) => f.severity,
      render: (f) => <StatusBadge status={f.severity} compact />,
    },
    {
      key: 'vuln',
      header: 'Vulnerability',
      render: (f) => (
        <div>
          <div className="font-medium text-[var(--text-primary)]">{f.title}</div>
          <div className="text-[11px] font-mono text-[var(--text-muted)]">
            {f.scanner} · {f.ruleId} · {f.category}
          </div>
        </div>
      ),
    },
    {
      key: 'file',
      header: 'Affected File',
      render: (f) => (
        <span className="font-mono text-[11.5px] text-[var(--text-secondary)]">
          {f.filePath ? `${f.filePath}${f.lineNumber ? `:${f.lineNumber}` : ''}` : '—'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      sortValue: (f) => f.status,
      render: (f) => <StatusBadge status={f.status} compact />,
    },
    {
      key: 'date',
      header: 'Detected',
      sortable: true,
      sortValue: (f) => Date.parse(f.createdAt),
      render: (f) => <span className="text-[12px] text-[var(--text-muted)]">{formatRelativeTime(f.createdAt)}</span>,
    },
  ];

  if (findings.isLoading) return <LoadingSkeleton rows={4} />;
  if (findings.isError) return <ErrorState message={(findings.error as Error).message} onRetry={() => void findings.refetch()} />;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Security Center"
        subtitle="Deterministic SAST, secret leakage, dependency CVE, prompt-injection, and tool-permission findings."
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <MetricCard label="Critical Findings" value={counts.critical} tone={counts.critical > 0 ? 'error' : 'neutral'} />
        <MetricCard label="High Findings" value={counts.high} tone={counts.high > 0 ? 'warning' : 'neutral'} />
        <MetricCard label="Medium Findings" value={counts.medium} tone="info" />
        <MetricCard label="Resolved Findings" value={counts.resolved} tone="success" />
      </div>

      <FilterPanel search={search} onSearchChange={setSearch} searchPlaceholder="Search by rule ID, vulnerability, or file...">
        <Select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="w-44">
          <option value="ALL">All Categories</option>
          <option value="SAST">Static Analysis (SAST)</option>
          <option value="SECRET">Secret Scanning</option>
          <option value="DEPEND">Dependency Scanning</option>
          <option value="PROMPT">Prompt Injection</option>
          <option value="TOOL">Tool Permissions</option>
        </Select>
        <Select value={sevFilter} onChange={(e) => setSevFilter(e.target.value)} className="w-36">
          <option value="ALL">All Severities</option>
          <option value="CRITICAL">CRITICAL</option>
          <option value="HIGH">HIGH</option>
          <option value="MEDIUM">MEDIUM</option>
          <option value="LOW">LOW</option>
        </Select>
      </FilterPanel>

      <DataTable
        data={filtered}
        columns={columns}
        rowKey={(f) => f.id}
        onRowClick={(f) => setSelected(f)}
        empty={
          <EmptyState
            title="Zero security findings matching filter"
            description="Deterministic scanners (Semgrep, Bandit, Gitleaks, Trivy/OSV, Prompt Guard) have not flagged any open findings for this filter."
          />
        }
      />

      <Drawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.title || ''}
        subtitle={selected ? `${selected.scanner} · ${selected.ruleId} · ${selected.category}` : ''}
      >
        {selected && (
          <div className="space-y-4 text-[13px]">
            <div className="flex items-center gap-2">
              <StatusBadge status={selected.severity} />
              <StatusBadge status={selected.status} />
            </div>
            {selected.filePath && (
              <div className="rounded-[8px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] p-3 font-mono text-[12px]">
                {selected.filePath}{selected.lineNumber ? `:${selected.lineNumber}` : ''}
              </div>
            )}
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">Description</div>
              <p className="text-[var(--text-secondary)]">{selected.description || 'No additional description recorded.'}</p>
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">Suggested Remediation</div>
              <p className="text-[var(--semantic-success)]">{selected.remediation || 'Review rule violation and apply parameterized / least-privilege fix.'}</p>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}

/* ── EVALUATION CENTER ─────────────────────────────────────────────────── */
export function EvaluationCenterPage() {
  const evals = useQuery({
    queryKey: ['evaluations'],
    queryFn: () => api.get<EvaluationResult[]>('/api/v1/evaluations'),
    refetchInterval: 8000,
  });

  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search, 160);
  const list = evals.data || [];

  const filtered = useMemo(() => {
    const q = debounced.trim().toLowerCase();
    return list.filter((e) => !q || e.metricName.toLowerCase().includes(q) || e.datasetName.toLowerCase().includes(q));
  }, [list, debounced]);

  const chartData = useMemo(
    () =>
      list.slice(0, 10).map((ev) => ({
        name: ev.metricName.slice(0, 18),
        score: Number((ev.score * 100).toFixed(1)),
        baseline: ev.baselineScore != null ? Number((ev.baselineScore * 100).toFixed(1)) : 0,
      })),
    [list]
  );

  const avgScore = list.length ? (list.reduce((s, e) => s + e.score, 0) / list.length) * 100 : null;
  const regressions = list.filter((e) => e.regressionDetected).length;

  const columns: ColumnDef<EvaluationResult>[] = [
    {
      key: 'metric',
      header: 'Metric / Dataset',
      render: (e) => (
        <div>
          <div className="font-medium text-[var(--text-primary)]">{e.metricName}</div>
          <div className="text-[11px] font-mono text-[var(--text-muted)]">{e.datasetName} · {e.evaluatorType}</div>
        </div>
      ),
    },
    {
      key: 'score',
      header: 'Score',
      align: 'right',
      sortable: true,
      sortValue: (e) => e.score,
      render: (e) => <span className="font-mono tabular-nums font-medium">{(e.score * 100).toFixed(1)}%</span>,
    },
    {
      key: 'baseline',
      header: 'Baseline',
      align: 'right',
      render: (e) => (
        <span className="font-mono tabular-nums text-[var(--text-secondary)]">
          {e.baselineScore != null ? `${(e.baselineScore * 100).toFixed(1)}%` : '—'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Result',
      render: (e) => <StatusBadge status={e.passed ? 'PASSED' : 'FAILED'} compact />,
    },
    {
      key: 'latency',
      header: 'Latency',
      align: 'right',
      render: (e) => <span className="font-mono text-[12px] tabular-nums">{formatDurationMs(e.latencyMs)}</span>,
    },
  ];

  if (evals.isLoading) return <LoadingSkeleton rows={4} />;
  if (evals.isError) return <ErrorState message={(evals.error as Error).message} onRetry={() => void evals.refetch()} />;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Evaluation Center"
        subtitle="Recorded AI quality evaluations, regression checks against historical baselines, and latency/cost measurements."
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <MetricCard label="Recorded Evaluations" value={list.length} />
        <MetricCard
          label="Mean Correctness Score"
          value={avgScore != null ? `${avgScore.toFixed(1)}%` : '—'}
          tone="success"
        />
        <MetricCard label="Regressions Detected" value={regressions} tone={regressions > 0 ? 'error' : 'neutral'} />
      </div>

      {chartData.length > 0 && (
        <Card className="space-y-3">
          <div className="text-[13px] font-semibold text-[var(--text-primary)]">Score vs Baseline (%)</div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-secondary)" />
                <XAxis dataKey="name" stroke="var(--text-muted)" fontSize={11} />
                <YAxis domain={[0, 100]} stroke="var(--text-muted)" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--bg-elevated)',
                    border: '1px solid var(--border-primary)',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="score" fill="#7C8CFF" radius={[4, 4, 0, 0]} name="Score %" />
                <Bar dataKey="baseline" fill="#35B779" radius={[4, 4, 0, 0]} name="Baseline %" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      <FilterPanel search={search} onSearchChange={setSearch} searchPlaceholder="Filter evaluation datasets or metrics..." />

      <DataTable
        data={filtered}
        columns={columns}
        rowKey={(e) => e.id}
        empty={
          <EmptyState
            title="No recorded evaluation runs yet"
            description="Completed quality evaluations emitted by the Evaluation Agent will populate charts and regression comparisons here."
          />
        }
      />
    </div>
  );
}

/* ── EVIDENCE CENTER ───────────────────────────────────────────────────── */
export function EvidenceCenterPage() {
  const [downloading, setDownloading] = useState(false);
  const [downloadErr, setDownloadErr] = useState<string | null>(null);

  const evidenceQuery = useQuery({
    queryKey: ['evidence-pack'],
    queryFn: () => api.get<EvidencePack>('/api/v1/evidence'),
    refetchInterval: 15000,
  });

  const handleDownload = async () => {
    setDownloading(true);
    setDownloadErr(null);
    try {
      await downloadAuthenticatedJson('/api/v1/evidence/export', 'apex-ai-evidence-pack.json');
    } catch (err) {
      setDownloadErr(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setDownloading(false);
    }
  };

  if (evidenceQuery.isLoading) return <LoadingSkeleton rows={4} />;
  if (evidenceQuery.isError) return <ErrorState message={(evidenceQuery.error as Error).message} onRetry={() => void evidenceQuery.refetch()} />;

  const pack = evidenceQuery.data!;
  const stateKeys: EvidenceStatus[] = ['PASSED', 'FAILED', 'NEEDS_REVIEW', 'NOT_EXECUTED', 'NOT_CONFIGURED', 'UNAVAILABLE'];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Evidence Center"
        subtitle="Six-state honest engineering verification telemetry. Never substitutes PASSED when checks are unexecuted or unconfigured."
        action={
          <Button size="sm" onClick={handleDownload} disabled={downloading}>
            <Download className="w-3.5 h-3.5" /> {downloading ? 'Exporting...' : 'Download Evidence Pack (.json)'}
          </Button>
        }
      />

      {downloadErr && <ErrorState message={downloadErr} />}

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {stateKeys.map((k) => (
          <MetricCard
            key={k}
            label={k.replace(/_/g, ' ')}
            value={pack.stateCounts?.[k] ?? 0}
            tone={k === 'PASSED' ? 'success' : k === 'FAILED' ? 'error' : k === 'NEEDS_REVIEW' ? 'warning' : 'neutral'}
          />
        ))}
      </div>

      <Card padding="none">
        <div className="px-4 py-3 border-b border-[var(--border-secondary)] flex items-center justify-between">
          <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">Live Subsystem Verification Gates</h2>
          <span className="text-[11px] font-mono text-[var(--text-muted)]">
            {pack.generatedAt ? new Date(pack.generatedAt).toLocaleTimeString() : '—'}
          </span>
        </div>
        <div className="divide-y divide-[var(--border-secondary)]">
          {(pack.liveChecks || []).map((item) => (
            <div key={item.id} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-medium text-[var(--text-primary)]">{item.title}</span>
                  <span className="text-[11px] font-mono text-[var(--text-muted)]">{item.category}</span>
                </div>
                <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">{item.summary}</p>
              </div>
              <StatusBadge status={item.status} compact />
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
