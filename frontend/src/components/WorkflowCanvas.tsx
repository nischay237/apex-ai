import React, { useCallback, useEffect } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  addEdge,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type Node,
} from '@xyflow/react';

interface WorkflowCanvasProps {
  graphJson: string;
  onGraphChange?: (nextJson: string) => void;
  readOnly?: boolean;
}

interface RawGraphNode {
  id: string;
  type?: string;
  position?: { x: number; y: number };
  data?: { label?: string; stage?: string; agent?: string };
}

interface RawGraphEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
}

export function WorkflowCanvas({ graphJson, onGraphChange, readOnly = false }: WorkflowCanvasProps) {
  const parsed = React.useMemo(() => {
    try {
      const obj = JSON.parse(graphJson) as { nodes?: RawGraphNode[]; edges?: RawGraphEdge[] };
      const nodes: Node[] = (obj.nodes || []).map((n: RawGraphNode) => ({
        id: n.id,
        position: n.position || { x: 0, y: 0 },
        data: {
          label: `${n.data?.label || n.id} (${(n.data?.agent || 'agent').toUpperCase()})`,
          stage: n.data?.stage,
          agent: n.data?.agent,
        },
        style: {
          background: n.type === 'gate' ? '#451a03' : '#0f172a',
          color: '#f8fafc',
          border: n.type === 'gate' ? '1px solid #f59e0b' : '1px solid #334155',
          borderRadius: 10,
          padding: '8px 12px',
          fontSize: 12,
          fontWeight: 500,
          width: 210,
        },
      }));
      const edges: Edge[] = (obj.edges || []).map((e: RawGraphEdge) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        label: e.label,
        animated: Boolean(e.label),
        style: { stroke: '#6366f1' },
      }));
      return { nodes, edges };
    } catch {
      return { nodes: [], edges: [] };
    }
  }, [graphJson]);

  const [nodes, setNodes, onNodesChange] = useNodesState(parsed.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(parsed.edges);

  useEffect(() => {
    setNodes(parsed.nodes);
    setEdges(parsed.edges);
  }, [parsed, setNodes, setEdges]);

  const emitChange = useCallback(
    (nextNodes: Node[], nextEdges: Edge[]) => {
      if (!onGraphChange) return;
      onGraphChange(
        JSON.stringify(
          {
            nodes: nextNodes.map((n) => ({
              id: n.id,
              position: n.position,
              data: n.data,
            })),
            edges: nextEdges.map((e) => ({
              id: e.id,
              source: e.source,
              target: e.target,
              label: e.label,
            })),
          },
          null,
          2
        )
      );
    },
    [onGraphChange]
  );

  const onConnect = useCallback(
    (params: Connection) => {
      if (readOnly) return;
      setEdges((eds) => {
        const next = addEdge({ ...params, style: { stroke: '#6366f1' } }, eds);
        emitChange(nodes, next);
        return next;
      });
    },
    [readOnly, setEdges, nodes, emitChange]
  );

  return (
    <div className="h-[460px] w-full rounded-xl border border-slate-800 bg-slate-950 overflow-hidden">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={readOnly ? undefined : onNodesChange}
        onEdgesChange={readOnly ? undefined : onEdgesChange}
        onConnect={onConnect}
        onNodeDragStop={() => emitChange(nodes, edges)}
        fitView
      >
        <Background color="#1e293b" gap={20} />
        <Controls />
        <MiniMap
          nodeColor="#6366f1"
          maskColor="rgba(2, 6, 23, 0.8)"
          style={{ background: '#0f172a' }}
        />
      </ReactFlow>
    </div>
  );
}
