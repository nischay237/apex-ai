import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { GitBranch, Plus, Trash2, Workflow } from 'lucide-react';
import { api } from '@/api/client';
import { useUiStore } from '@/stores/uiStore';
import type { Project, Repository, WorkflowDef, WorkflowExecution } from '@/types/apex';
import {
  Button,
  Card,
  ConfirmationDialog,
  EmptyState,
  ErrorState,
  FilterPanel,
  Input,
  LoadingSkeleton,
  Modal,
  PageHeader,
  Select,
  StatusBadge,
  Textarea,
} from '@/components/ui';
import { formatCurrency, formatRelativeTime, useDebouncedValue } from '@/utils/formatters';

export function ProjectsPage() {
  const qc = useQueryClient();
  const { setActiveRoute, setSelectedProjectId, pushToast } = useUiStore();

  const projects = useQuery({ queryKey: ['projects'], queryFn: () => api.get<Project[]>('/api/v1/projects') });
  const repos = useQuery({ queryKey: ['repositories'], queryFn: () => api.get<Repository[]>('/api/v1/repositories') });
  const workflows = useQuery({ queryKey: ['workflows'], queryFn: () => api.get<WorkflowDef[]>('/api/v1/workflows') });
  const executions = useQuery({ queryKey: ['executions'], queryFn: () => api.get<WorkflowExecution[]>('/api/v1/executions') });

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 180);
  const [sortBy, setSortBy] = useState<'recent' | 'name' | 'budget'>('recent');
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [defaultBranch, setDefaultBranch] = useState('main');
  const [monthlyBudgetUsd, setMonthlyBudgetUsd] = useState('150');

  const createMutation = useMutation({
    mutationFn: () =>
      api.post<Project>('/api/v1/projects', {
        name: name.trim(),
        description: description.trim() || undefined,
        defaultBranch: defaultBranch.trim() || 'main',
        monthlyBudgetUsd: Number(monthlyBudgetUsd) || 100,
      }),
    onSuccess: (created) => {
      void qc.invalidateQueries({ queryKey: ['projects'] });
      setCreateOpen(false);
      setName('');
      setDescription('');
      pushToast({ tone: 'success', title: 'Project created', description: `${created.name} is ready for repository connections.` });
    },
    onError: (err) => {
      pushToast({ tone: 'error', title: 'Failed to create project', description: err instanceof Error ? err.message : String(err) });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/api/v1/projects/${id}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['projects'] });
      setDeleteTarget(null);
      pushToast({ tone: 'info', title: 'Project removed' });
    },
    onError: (err) => {
      pushToast({ tone: 'error', title: 'Delete failed', description: err instanceof Error ? err.message : String(err) });
    },
  });

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    const list = (projects.data || []).filter(
      (p) => !q || p.name.toLowerCase().includes(q) || (p.description || '').toLowerCase().includes(q) || p.slug.toLowerCase().includes(q)
    );
    return [...list].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'budget') return Number(b.monthlyBudgetUsd || 0) - Number(a.monthlyBudgetUsd || 0);
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
  }, [projects.data, debouncedSearch, sortBy]);

  if (projects.isLoading) return <LoadingSkeleton rows={4} />;
  if (projects.isError) return <ErrorState message={(projects.error as Error).message} onRetry={() => void projects.refetch()} />;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Projects"
        subtitle="Manage engineering workspaces, repository bindings, budgets, and active workflow pipelines."
        action={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="w-3.5 h-3.5" />
            Create Project
          </Button>
        }
      />

      <FilterPanel search={search} onSearchChange={setSearch} searchPlaceholder="Search projects by name or slug...">
        <Select value={sortBy} onChange={(e) => setSortBy(e.target.value as 'recent' | 'name' | 'budget')} className="w-40">
          <option value="recent">Sort: Newest</option>
          <option value="name">Sort: Name</option>
          <option value="budget">Sort: Monthly Budget</option>
        </Select>
      </FilterPanel>

      {!filtered.length ? (
        <EmptyState
          title="No projects match your filter"
          description="Create a project to connect repositories, author multi-agent workflows, and enforce budget boundaries."
          action={
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="w-3.5 h-3.5" /> Create Project
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((proj) => {
            const projRepos = (repos.data || []).filter((r) => r.projectId === proj.id);
            const projWorkflows = (workflows.data || []).filter((w) => w.projectId === proj.id);
            const projExecs = (executions.data || []).filter((e) => e.projectId === proj.id);
            const failedCount = projExecs.filter((e) => e.status === 'FAILED').length;
            const healthStatus = failedCount > 0 ? 'DEGRADED' : projRepos.length > 0 ? 'HEALTHY' : 'IDLE';
            const lastExec = projExecs[0];

            return (
              <Card key={proj.id} className="flex flex-col justify-between gap-4 hover:border-[var(--border-primary)] transition-colors">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="text-[14.5px] font-semibold text-[var(--text-primary)] truncate">{proj.name}</h2>
                      <div className="text-[11px] font-mono text-[var(--text-muted)]">
                        {proj.slug} · branch: {proj.defaultBranch}
                      </div>
                    </div>
                    <StatusBadge status={healthStatus} compact />
                  </div>

                  <p className="text-[12.5px] text-[var(--text-secondary)] line-clamp-2 min-h-[36px]">
                    {proj.description || 'Tenant-isolated engineering project managed by APEX AI.'}
                  </p>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--border-secondary)] text-[12px]">
                    <div>
                      <div className="text-[11px] text-[var(--text-muted)]">Repos</div>
                      <div className="font-mono font-medium text-[var(--text-primary)] tabular-nums">{projRepos.length}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[var(--text-muted)]">Workflows</div>
                      <div className="font-mono font-medium text-[var(--text-primary)] tabular-nums">{projWorkflows.length}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[var(--text-muted)]">Monthly Cap</div>
                      <div className="font-mono font-medium text-[var(--text-primary)] tabular-nums">
                        {formatCurrency(proj.monthlyBudgetUsd, 0)}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-[var(--border-secondary)] flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                    {lastExec ? `Last run ${formatRelativeTime(lastExec.createdAt)}` : `Created ${formatRelativeTime(proj.createdAt)}`}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      size="xs"
                      variant="secondary"
                      onClick={() => {
                        setSelectedProjectId(proj.id);
                        setActiveRoute('repositories');
                      }}
                    >
                      <GitBranch className="w-3 h-3" /> Repos
                    </Button>
                    <Button
                      size="xs"
                      variant="secondary"
                      onClick={() => {
                        setSelectedProjectId(proj.id);
                        setActiveRoute('workflows');
                      }}
                    >
                      <Workflow className="w-3 h-3" /> Graph
                    </Button>
                    <Button
                      size="xs"
                      variant="ghost"
                      aria-label={`Delete project ${proj.name}`}
                      onClick={() => setDeleteTarget(proj)}
                    >
                      <Trash2 className="w-3.5 h-3.5 text-[var(--text-muted)] hover:text-[var(--semantic-error)]" />
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Project"
        description="Initialize an isolated project scope for repositories, workflows, and execution cost caps."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => createMutation.mutate()}
              disabled={!name.trim() || createMutation.isPending}
            >
              {createMutation.isPending ? 'Creating...' : 'Create Project'}
            </Button>
          </>
        }
      >
        <div className="space-y-3.5">
          <div>
            <label htmlFor="proj-name" className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
              Project Name
            </label>
            <Input id="proj-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="payments-core-service" />
          </div>
          <div>
            <label htmlFor="proj-desc" className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
              Description
            </label>
            <Textarea
              id="proj-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Mission-critical backend service governed by autonomous PR and QA checks."
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="proj-branch" className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                Default Branch
              </label>
              <Input id="proj-branch" value={defaultBranch} onChange={(e) => setDefaultBranch(e.target.value)} />
            </div>
            <div>
              <label htmlFor="proj-budget" className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                Monthly AI Budget (USD)
              </label>
              <Input
                id="proj-budget"
                type="number"
                min={0}
                value={monthlyBudgetUsd}
                onChange={(e) => setMonthlyBudgetUsd(e.target.value)}
              />
            </div>
          </div>
        </div>
      </Modal>

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        title={`Delete project "${deleteTarget?.name || ''}"?`}
        description="This permanently deletes the project record within your organization."
        consequence="Associated repository references and workflows tied to this project will no longer be selectable."
        confirmLabel="Delete Project"
        loading={deleteMutation.isPending}
      />
    </div>
  );
}
