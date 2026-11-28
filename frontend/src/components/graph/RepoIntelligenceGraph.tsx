import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  type Edge,
  type Node,
} from '@xyflow/react';
import { AlertTriangle, RefreshCw, Search } from 'lucide-react';
import { api } from '@/api/client';
import { Button, Card, EmptyState, Input, LoadingState, StatusBadge } from '@/components/ui';
import { parseJsonSafe } from '@/utils/formatters';

interface RawRepoNode {
  id: string;
  label: string;
  kind: 'module' | 'package' | 'class' | 'function' | 'api' | 'entity' | 'test' | 'external_service';
  file_path?: string;
  language?: string;
  line?: number;
}

interface RawRepoEdge {
  id: string;
  source: string;
  target: string;
  relation: string;
}

interface RawImpact {
  target_id: string;
  incoming_dependencies: string[];
  outgoing_dependencies: string[];
  impacted_files: string[];
  related_tests: string[];
  affected_apis: string[];
}

interface RepoGraphPayload {
  indexing_status: 'COMPLETE' | 'PARTIAL' | 'EMPTY';
  supported_languages: string[];
  analyzed_files: number;
  unsupported_files: string[];
  nodes: RawRepoNode[];
  edges: RawRepoEdge[];
  impact?: RawImpact | null;
}

const KIND_ORDER: Record<string, number> = {
  api: 0,
  module: 1,
  class: 2,
  function: 2,
  entity: 3,
  test: 4,
  external_service: 4,
};

export function RepoIntelligenceGraph({ repositoryId }: { repositoryId: string }) {
  const [search, setSearch] = useState('');
  const [focusPath, setFocusPath] = useState('');
  const [kindFilter, setKindFilter] = useState('all');

  const graphQuery = useQuery({
    queryKey: ['repo-graph', repositoryId, focusPath],
    queryFn: async () => {
      const qs = focusPath ? `?focus=${encodeURIComponent(focusPath)}` : '';
      const raw = await api.get<string | RepoGraphPayload>(`/api/v1/repositories/${repositoryId}/graph${qs}`);
      return typeof raw === 'string'
        ? parseJsonSafe<RepoGraphPayload>(raw, {
            indexing_status: 'EMPTY',
            supported_languages: ['Python (AST)', 'Java', 'TypeScript/JS'],
            analyzed_files: 0,
            unsupported_files: [],
            nodes: [],
            edges: [],
          })
        : raw;
    },
    enabled: Boolean(repositoryId),
  });

  const payload = graphQuery.data;

  const { flowNodes, flowEdges } = useMemo(() => {
    if (!payload?.nodes?.length) return { flowNodes: [] as Node[], flowEdges: [] as Edge[] };

    const q = search.trim().toLowerCase();
    const visibleRaw = payload.nodes.filter((n) => {
      if (kindFilter !== 'all' && n.kind !== kindFilter) return false;
      return !q || n.label.toLowerCase().includes(q) || (n.file_path || '').toLowerCase().includes(q);
    });
    const visibleIds = new Set(visibleRaw.map((n) => n.id));
    const impactIds = new Set([
      ...(payload.impact?.incoming_dependencies || []),
      ...(payload.impact?.outgoing_dependencies || []),
      payload.impact?.target_id || '',
    ]);

    const colCounters: Record<number, number> = {};
    const flowNodes: Node[] = visibleRaw.map((n) => {
      const col = KIND_ORDER[n.kind] ?? 1;
      const row = colCounters[col] ?? 0;
      colCounters[col] = row + 1;
      const isImpacted = impactIds.has(n.id);
      const isTarget = payload.impact?.target_id === n.id;

      return {
        id: n.id,
        position: { x: col * 260, y: row * 86 },
        data: { label: `${n.kind.toUpperCase()} · ${n.label}` },
        style: {
          background: isTarget ? 'var(--accent-primary-soft)' : 'var(--bg-card)',
          color: 'var(--text-primary)',
          border: isTarget
            ? '1.5px solid var(--accent-primary)'
            : isImpacted
            ? '1.5px solid var(--semantic-warning)'
            : '1px solid var(--border-primary)',
          borderRadius: 8,
          padding: '8px 10px',
          fontSize: 11.5,
          width: 220,
        },
      };
    });

    const flowEdges: Edge[] = payload.edges
      .filter((e) => visibleIds.has(e.source) && visibleIds.has(e.target))
      .map((e) => {
        const hot = impactIds.has(e.source) && impactIds.has(e.target);
        return {
          id: e.id,
          source: e.source,
          target: e.target,
          label: e.relation,
          style: {
            stroke: hot ? '#E8AC4D' : '#687384',
            strokeWidth: hot ? 2 : 1.2,
          },
          labelStyle: { fill: 'var(--text-muted)', fontSize: 10 },
        };
      });

    return { flowNodes, flowEdges };
  }, [payload, search, kindFilter]);

  if (graphQuery.isLoading) return <LoadingState label="Analyzing AST repository dependency graph..." />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search module, API, test..."
              className="pl-8 h-8 text-[12px]"
            />
          </div>
          <select
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value)}
            aria-label="Filter node type"
            className="h-8 px-2.5 rounded-[7px] border border-[var(--border-primary)] bg-[var(--bg-secondary)] text-[12px] text-[var(--text-primary)]"
          >
            <option value="all">All node kinds</option>
            <option value="module">Modules</option>
            <option value="class">Classes</option>
            <option value="api">APIs</option>
            <option value="entity">Entities</option>
            <option value="test">Tests</option>
            <option value="external_service">External Services</option>
          </select>
          {focusPath && (
            <Button size="xs" variant="secondary" onClick={() => setFocusPath('')}>
              Clear impact focus
            </Button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {payload && <StatusBadge status={payload.indexing_status} compact />}
          <Button size="xs" variant="secondary" onClick={() => void graphQuery.refetch()}>
            <RefreshCw className="w-3 h-3" /> Refresh Graph
          </Button>
        </div>
      </div>

      {!payload || payload.nodes.length === 0 ? (
        <EmptyState
          title="Repository dependency graph is empty"
          description="Trigger Re-index RAG on a repository containing supported Python (.py), Java (.java), or TypeScript (.ts/.tsx) source files. APEX AI never fabricates placeholder dependencies."
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-8 h-[420px] rounded-[10px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] overflow-hidden">
            <ReactFlow
              nodes={flowNodes}
              edges={flowEdges}
              onNodeClick={(_, node) => setFocusPath(node.id)}
              fitView
            >
              <Background variant={BackgroundVariant.Dots} color="var(--border-primary)" gap={20} size={1} />
              <Controls />
              <MiniMap style={{ background: 'var(--bg-card)' }} nodeColor="#7C8CFF" />
            </ReactFlow>
          </div>

          <Card className="xl:col-span-4 space-y-3 text-[12px]" padding="md">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[var(--text-primary)]">Change Impact Inspector</span>
              <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                {payload.analyzed_files} files · {payload.edges.length} edges
              </span>
            </div>

            {payload.impact ? (
              <div className="space-y-2.5">
                <div className="font-mono text-[11.5px] text-[var(--accent-primary)] break-all">
                  Focus: {payload.impact.target_id}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-[7px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] p-2">
                    <div className="text-[10.5px] text-[var(--text-muted)]">Upstream Callers</div>
                    <div className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                      {payload.impact.incoming_dependencies.length}
                    </div>
                  </div>
                  <div className="rounded-[7px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] p-2">
                    <div className="text-[10.5px] text-[var(--text-muted)]">Downstream Deps</div>
                    <div className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                      {payload.impact.outgoing_dependencies.length}
                    </div>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-medium text-[var(--text-secondary)] mb-1">Related Tests</div>
                  {payload.impact.related_tests.length ? (
                    <div className="flex flex-wrap gap-1">
                      {payload.impact.related_tests.map((t) => (
                        <span key={t} className="px-2 py-0.5 rounded bg-[var(--semantic-success-soft)] text-[var(--semantic-success)] font-mono text-[11px]">
                          {t}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="text-[11px] text-[var(--text-muted)]">No directly linked tests found.</span>
                  )}
                </div>
                <div>
                  <div className="text-[11px] font-medium text-[var(--text-secondary)] mb-1">Potentially Affected APIs</div>
                  {payload.impact.affected_apis.length ? (
                    <div className="space-y-1">
                      {payload.impact.affected_apis.map((a) => (
                        <div key={a} className="font-mono text-[11px] text-[var(--semantic-warning)]">
                          {a}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <span className="text-[11px] text-[var(--text-muted)]">No exposed API routes impacted.</span>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-[var(--text-secondary)]">
                Click any node in the graph to trace verified upstream callers, downstream dependencies, related test suites, and affected endpoints.
              </p>
            )}

            {payload.unsupported_files.length > 0 && (
              <div className="pt-2 border-t border-[var(--border-secondary)] text-[11px] text-[var(--semantic-warning)] flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  Partial index: {payload.unsupported_files.length} unsupported file(s) skipped (supported: {payload.supported_languages.join(', ')}).
                </span>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
