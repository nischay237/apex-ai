import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Plus, RefreshCw, Search } from 'lucide-react';
import { api } from '@/api/client';
import { useUiStore } from '@/stores/uiStore';
import type {
  DeploymentRecord,
  Project,
  RagCitation,
  Repository,
  WorkflowExecution,
} from '@/types/apex';
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  FilterPanel,
  Input,
  LoadingSkeleton,
  LogViewer,
  Modal,
  PageHeader,
  Select,
  StatusBadge,
  Tabs,
  type ColumnDef,
} from '@/components/ui';
import { formatRelativeTime, parseJsonSafe, useDebouncedValue } from '@/utils/formatters';
import { RepoIntelligenceGraph } from '@/components/graph/RepoIntelligenceGraph';

type RepoDetailTab = 'overview' | 'files' | 'commits' | 'issues' | 'prs' | 'architecture' | 'intelligence';

export function RepositoriesPage() {
  const qc = useQueryClient();
  const { selectedProjectId, pushToast } = useUiStore();

  const projects = useQuery({ queryKey: ['projects'], queryFn: () => api.get<Project[]>('/api/v1/projects') });
  const repos = useQuery({ queryKey: ['repositories'], queryFn: () => api.get<Repository[]>('/api/v1/repositories') });
  const executions = useQuery({ queryKey: ['executions'], queryFn: () => api.get<WorkflowExecution[]>('/api/v1/executions') });
  const deployments = useQuery({ queryKey: ['deployments'], queryFn: () => api.get<DeploymentRecord[]>('/api/v1/deployments') });

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 180);
  const [scopeFilter, setScopeFilter] = useState('ALL');
  const [selectedRepoId, setSelectedRepoId] = useState('');
  const [detailTab, setDetailTab] = useState<RepoDetailTab>('overview');
  const [connectOpen, setConnectOpen] = useState(false);

  const [owner, setOwner] = useState('nischay237');
  const [name, setName] = useState('');
  const [accessScope, setAccessScope] = useState('PR_ONLY');
  const [projectId, setProjectId] = useState('');

  const [ragQuery, setRagQuery] = useState('authentication refresh token security');
  const [citations, setCitations] = useState<RagCitation[]>([]);
  const [ragErr, setRagErr] = useState<string | null>(null);

  const connectRepo = useMutation({
    mutationFn: () =>
      api.post<Repository>('/api/v1/repositories', {
        projectId: projectId || selectedProjectId || projects.data?.[0]?.id,
        owner: owner.trim(),
        name: name.trim(),
        accessScope,
      }),
    onSuccess: (created) => {
      void qc.invalidateQueries({ queryKey: ['repositories'] });
      setConnectOpen(false);
      setName('');
      setSelectedRepoId(created.id);
      pushToast({ tone: 'success', title: 'Repository connected', description: created.fullName });
    },
    onError: (err) => {
      pushToast({ tone: 'error', title: 'Connection failed', description: err instanceof Error ? err.message : String(err) });
    },
  });

  const indexRepo = useMutation({
    mutationFn: (id: string) => api.post(`/api/v1/repositories/${id}/index`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['repositories'] });
      pushToast({ tone: 'success', title: 'Hybrid RAG index updated' });
    },
    onError: (err) => {
      pushToast({ tone: 'error', title: 'Indexing error', description: err instanceof Error ? err.message : String(err) });
    },
  });

  const rotateCreds = useMutation({
    mutationFn: () => api.post<{ rotatedCount?: number }>('/api/v1/repositories/credentials/rotate'),
    onSuccess: () => {
      pushToast({ tone: 'success', title: 'Credential rotation executed', description: 'Stored AES-256-GCM secrets re-encrypted under active key version.' });
    },
    onError: (err) => {
      pushToast({ tone: 'error', title: 'Rotation failed', description: err instanceof Error ? err.message : String(err) });
    },
  });

  const ragSearchMutation = useMutation({
    mutationFn: async (repoId: string) => {
      const raw = await api.post<string | { citations?: RagCitation[] }>(`/api/v1/repositories/${repoId}/search`, {
        query: ragQuery,
        topK: 6,
      });
      const parsed = typeof raw === 'string' ? parseJsonSafe<{ citations?: RagCitation[] }>(raw, {}) : raw;
      return parsed.citations || [];
    },
    onSuccess: (hits) => {
      setRagErr(null);
      setCitations(hits);
    },
    onError: (err) => {
      setRagErr(err instanceof Error ? err.message : 'Hybrid RAG search failed');
    },
  });

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return (repos.data || []).filter((r) => {
      if (selectedProjectId && r.projectId !== selectedProjectId) return false;
      if (scopeFilter !== 'ALL' && r.accessScope !== scopeFilter) return false;
      return !q || r.fullName.toLowerCase().includes(q) || r.defaultBranch.toLowerCase().includes(q);
    });
  }, [repos.data, selectedProjectId, scopeFilter, debouncedSearch]);

  const activeRepo = filtered.find((r) => r.id === selectedRepoId) || filtered[0] || null;
  const repoExecs = (executions.data || []).filter((e) => activeRepo && e.repositoryId === activeRepo.id);
  const repoPrs = (deployments.data || []).filter((d) => activeRepo && d.projectId === activeRepo.projectId && Boolean(d.prUrl));

  const extractedFiles = useMemo(() => {
    const set = new Set<string>();
    repoExecs.forEach((ex) => {
      const parsed = parseJsonSafe<{ files?: Array<{ path: string }> }>(ex.generatedDiffJson, {});
      (parsed.files || []).forEach((f) => set.add(f.path));
    });
    return Array.from(set);
  }, [repoExecs]);

  const columns: ColumnDef<Repository>[] = [
    {
      key: 'name',
      header: 'Repository',
      sortable: true,
      sortValue: (r) => r.fullName,
      render: (r) => (
        <div>
          <div className="font-mono text-[12.5px] font-medium text-[var(--text-primary)]">{r.fullName}</div>
          <div className="text-[11px] text-[var(--text-muted)]">{r.provider} · {r.accessScope}</div>
        </div>
      ),
    },
    {
      key: 'branch',
      header: 'Branch',
      sortable: true,
      sortValue: (r) => r.defaultBranch,
      render: (r) => <span className="font-mono text-[12px] text-[var(--text-secondary)]">{r.defaultBranch}</span>,
    },
    {
      key: 'chunks',
      header: 'Indexed Chunks',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.indexedChunkCount,
      render: (r) => <span className="font-mono text-[12px] tabular-nums">{r.indexedChunkCount.toLocaleString()}</span>,
    },
    {
      key: 'sync',
      header: 'Last Sync',
      sortable: true,
      sortValue: (r) => (r.lastIndexedAt ? Date.parse(r.lastIndexedAt) : 0),
      render: (r) => <span className="text-[12px] text-[var(--text-secondary)]">{formatRelativeTime(r.lastIndexedAt)}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      sortValue: (r) => r.status,
      render: (r) => <StatusBadge status={r.status} compact />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <Button
          size="xs"
          variant="secondary"
          onClick={(e) => {
            e.stopPropagation();
            indexRepo.mutate(r.id);
          }}
          disabled={indexRepo.isPending}
        >
          <RefreshCw className="w-3 h-3" /> Index
        </Button>
      ),
    },
  ];

  if (repos.isLoading) return <LoadingSkeleton rows={4} />;
  if (repos.isError) return <ErrorState message={(repos.error as Error).message} onRetry={() => void repos.refetch()} />;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Repositories"
        subtitle="Connect GitHub repositories with least-privilege scopes, AES-256-GCM credentials, and tenant-isolated Hybrid RAG indexing."
        action={
          <>
            <Button variant="secondary" onClick={() => rotateCreds.mutate()} disabled={rotateCreds.isPending}>
              <KeyRound className="w-3.5 h-3.5" />
              Rotate Keys
            </Button>
            <Button onClick={() => setConnectOpen(true)}>
              <Plus className="w-3.5 h-3.5" />
              Connect Repository
            </Button>
          </>
        }
      />

      <FilterPanel search={search} onSearchChange={setSearch} searchPlaceholder="Filter repositories or branches...">
        <Select value={scopeFilter} onChange={(e) => setScopeFilter(e.target.value)} className="w-44">
          <option value="ALL">All Scopes</option>
          <option value="READ_ONLY">READ_ONLY</option>
          <option value="PR_ONLY">PR_ONLY</option>
          <option value="STAGING_DEPLOY">STAGING_DEPLOY</option>
        </Select>
      </FilterPanel>

      <DataTable
        data={filtered}
        columns={columns}
        rowKey={(r) => r.id}
        selectedKey={activeRepo?.id}
        onRowClick={(r) => setSelectedRepoId(r.id)}
        empty={
          <EmptyState
            title="No repositories connected"
            description="Connect a GitHub repository to enable Hybrid RAG code intelligence and branch-protected PR generation."
            action={
              <Button size="sm" onClick={() => setConnectOpen(true)}>
                <Plus className="w-3.5 h-3.5" /> Connect Repository
              </Button>
            }
          />
        }
      />

      {activeRepo && (
        <Card padding="none">
          <div className="px-4 pt-4 pb-0 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-[15px] font-semibold font-mono text-[var(--text-primary)]">{activeRepo.fullName}</h2>
                <StatusBadge status={activeRepo.status} compact />
              </div>
              <p className="text-[12px] text-[var(--text-muted)] mt-0.5">
                {activeRepo.cloneUrl} · commit: {activeRepo.lastIndexedCommitSha?.slice(0, 8) || 'not indexed'}
              </p>
            </div>
            <Button size="sm" variant="secondary" onClick={() => indexRepo.mutate(activeRepo.id)} disabled={indexRepo.isPending}>
              <RefreshCw className="w-3.5 h-3.5" /> Re-index RAG
            </Button>
          </div>

          <div className="px-4 mt-3">
            <Tabs<RepoDetailTab>
              value={detailTab}
              onChange={setDetailTab}
              tabs={[
                { id: 'overview', label: 'Overview' },
                { id: 'files', label: 'Files', count: extractedFiles.length },
                { id: 'commits', label: 'Commits', count: repoExecs.length },
                { id: 'issues', label: 'Issues' },
                { id: 'prs', label: 'Pull Requests', count: repoPrs.length },
                { id: 'architecture', label: 'Architecture' },
                { id: 'intelligence', label: 'Code Intelligence (RAG)' },
              ]}
            />
          </div>

          <div className="p-4">
            {detailTab === 'overview' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-[12px]">
                <div className="rounded-[8px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] p-3">
                  <div className="text-[var(--text-muted)]">Provider</div>
                  <div className="font-mono text-[var(--text-primary)] mt-1">{activeRepo.provider}</div>
                </div>
                <div className="rounded-[8px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] p-3">
                  <div className="text-[var(--text-muted)]">Access Scope</div>
                  <div className="font-mono text-[var(--text-primary)] mt-1">{activeRepo.accessScope}</div>
                </div>
                <div className="rounded-[8px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] p-3">
                  <div className="text-[var(--text-muted)]">Indexed Chunks</div>
                  <div className="font-mono text-[var(--text-primary)] mt-1 tabular-nums">{activeRepo.indexedChunkCount}</div>
                </div>
                <div className="rounded-[8px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] p-3">
                  <div className="text-[var(--text-muted)]">Linked Executions</div>
                  <div className="font-mono text-[var(--text-primary)] mt-1 tabular-nums">{repoExecs.length}</div>
                </div>
              </div>
            )}

            {detailTab === 'files' &&
              (!extractedFiles.length ? (
                <EmptyState
                  title="No workspace file diffs recorded yet"
                  description="Files modified or generated during autonomous workflows for this repository will be listed here."
                />
              ) : (
                <div className="divide-y divide-[var(--border-secondary)] rounded-[8px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)]">
                  {extractedFiles.map((file) => (
                    <div key={file} className="px-3.5 py-2 font-mono text-[12px] text-[var(--text-primary)]">
                      {file}
                    </div>
                  ))}
                </div>
              ))}

            {detailTab === 'commits' &&
              (!repoExecs.length ? (
                <EmptyState
                  title="No tracked workflow commits yet"
                  description="Run an engineering workflow against this repository to inspect generated branches and commit SHAs."
                />
              ) : (
                <div className="divide-y divide-[var(--border-secondary)] rounded-[8px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)]">
                  {repoExecs.map((ex) => {
                    const diff = parseJsonSafe<{ branch?: string; commitSha?: string }>(ex.generatedDiffJson, {});
                    return (
                      <div key={ex.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-[12px]">
                        <div className="min-w-0">
                          <div className="text-[var(--text-primary)] truncate">{ex.userRequest}</div>
                          <div className="font-mono text-[11px] text-[var(--text-muted)]">
                            {diff.branch || activeRepo.defaultBranch} · {diff.commitSha || ex.id.slice(0, 8)}
                          </div>
                        </div>
                        <StatusBadge status={ex.status} compact />
                      </div>
                    );
                  })}
                </div>
              ))}

            {detailTab === 'issues' && (
              <EmptyState
                title="GitHub issue sync not configured"
                description="Configure a GitHub webhook or personal access token in repository credentials to ingest live repository issues without fabricated placeholders."
              />
            )}

            {detailTab === 'prs' &&
              (!repoPrs.length ? (
                <EmptyState
                  title="No pull requests opened yet"
                  description="Approval-gated pull requests created by the Software Engineering Agent will appear here with direct GitHub links."
                />
              ) : (
                <div className="divide-y divide-[var(--border-secondary)] rounded-[8px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)]">
                  {repoPrs.map((d) => (
                    <div key={d.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-[12px]">
                      <div className="font-mono">
                        <a href={d.prUrl} target="_blank" rel="noreferrer" className="text-[var(--accent-primary)] hover:underline">
                          PR #{d.prNumber}
                        </a>
                        <span className="text-[var(--text-muted)] ml-2">{d.commitSha}</span>
                      </div>
                      <StatusBadge status={d.status} compact />
                    </div>
                  ))}
                </div>
              ))}

            {detailTab === 'architecture' && (
              <div className="space-y-4">
                <RepoIntelligenceGraph repositoryId={activeRepo.id} />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[12px]">
                  <div className="rounded-[8px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] p-3">
                    <div className="text-[var(--text-muted)]">Branch Protection</div>
                    <div className="text-[var(--text-primary)] mt-1">Direct push to main/master blocked</div>
                  </div>
                  <div className="rounded-[8px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] p-3">
                    <div className="text-[var(--text-muted)]">Credential Encryption</div>
                    <div className="text-[var(--text-primary)] mt-1">Versioned AES-256-GCM</div>
                  </div>
                  <div className="rounded-[8px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] p-3">
                    <div className="text-[var(--text-muted)]">Retrieval &amp; Graph</div>
                    <div className="text-[var(--text-primary)] mt-1">AST Impact Graph + Hybrid RAG</div>
                  </div>
                </div>
              </div>
            )}

            {detailTab === 'intelligence' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row gap-2">
                  <Input
                    value={ragQuery}
                    onChange={(e) => setRagQuery(e.target.value)}
                    placeholder="Search symbols, security filters, migrations, or runbooks via Hybrid RAG..."
                  />
                  <Button
                    onClick={() => ragSearchMutation.mutate(activeRepo.id)}
                    disabled={!ragQuery.trim() || ragSearchMutation.isPending}
                  >
                    <Search className="w-3.5 h-3.5" />
                    {ragSearchMutation.isPending ? 'Searching...' : 'Query RAG'}
                  </Button>
                </div>

                {ragErr && <ErrorState message={ragErr} />}

                {!citations.length ? (
                  <EmptyState
                    title="Submit a Hybrid RAG query"
                    description="Run semantic + BM25 search against indexed repository chunks to inspect ranked file:line@commit citations."
                  />
                ) : (
                  <div className="space-y-3">
                    {citations.map((c, idx) => (
                      <div key={`${c.file_path}-${idx}`} className="space-y-2">
                        <div className="flex items-center justify-between text-[12px] font-mono">
                          <span className="text-[var(--accent-primary)]">
                            {c.file_path}:{c.line_start}-{c.line_end}@{c.commit_sha}
                          </span>
                          <span className="text-[var(--semantic-success)] tabular-nums">
                            score {c.score.toFixed(4)}
                          </span>
                        </div>
                        <LogViewer content={c.snippet} title={c.file_path} maxHeight="max-h-44" />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </Card>
      )}

      <Modal
        open={connectOpen}
        onClose={() => setConnectOpen(false)}
        title="Connect GitHub Repository"
        description="Bind a repository to a workspace project with explicit least-privilege access scope."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setConnectOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => connectRepo.mutate()}
              disabled={!owner.trim() || !name.trim() || !projects.data?.length || connectRepo.isPending}
            >
              {connectRepo.isPending ? 'Connecting...' : 'Connect Repository'}
            </Button>
          </>
        }
      >
        <div className="space-y-3.5">
          <div>
            <label htmlFor="repo-proj" className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
              Project
            </label>
            <Select
              id="repo-proj"
              value={projectId || selectedProjectId || projects.data?.[0]?.id || ''}
              onChange={(e) => setProjectId(e.target.value)}
            >
              {(projects.data || []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="repo-owner" className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                GitHub Owner
              </label>
              <Input id="repo-owner" value={owner} onChange={(e) => setOwner(e.target.value)} />
            </div>
            <div>
              <label htmlFor="repo-name" className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                Repository Name
              </label>
              <Input id="repo-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="employee-service" />
            </div>
          </div>
          <div>
            <label htmlFor="repo-scope" className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
              Access Scope
            </label>
            <Select id="repo-scope" value={accessScope} onChange={(e) => setAccessScope(e.target.value)}>
              <option value="READ_ONLY">READ_ONLY (RAG &amp; analysis only)</option>
              <option value="PR_ONLY">PR_ONLY (Feature branches &amp; approval-gated PRs)</option>
              <option value="STAGING_DEPLOY">STAGING_DEPLOY (PRs + approval-gated staging)</option>
            </Select>
          </div>
        </div>
      </Modal>
    </div>
  );
}
