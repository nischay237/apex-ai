import React, { useMemo } from 'react';
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  type Connection,
  type Edge,
  type OnEdgesChange,
  type OnNodesChange,
} from '@xyflow/react';
import { WorkflowNode, type ApexFlowNode } from './WorkflowNode';

const nodeTypes = { apexNode: WorkflowNode };

export interface GraphValidationIssue {
  nodeId?: string;
  severity: 'error' | 'warning';
  message: string;
}

export function validateWorkflowGraph(nodes: ApexFlowNode[], edges: Edge[]): GraphValidationIssue[] {
  const issues: GraphValidationIssue[] = [];
  if (!nodes.length) {
    issues.push({ severity: 'error', message: 'Workflow has no nodes. Add at least one Trigger or AI Agent node.' });
    return issues;
  }

  const incoming = new Map<string, number>();
  const outgoing = new Map<string, number>();
  edges.forEach((e) => {
    outgoing.set(e.source, (outgoing.get(e.source) || 0) + 1);
    incoming.set(e.target, (incoming.get(e.target) || 0) + 1);
  });

  for (const node of nodes) {
    if (!String(node.data.label || '').trim()) {
      issues.push({ nodeId: node.id, severity: 'error', message: `Node "${node.id}" is missing a label.` });
    }
    if (node.data.category === 'ai_agent' && !String(node.data.agent || '').trim()) {
      issues.push({ nodeId: node.id, severity: 'error', message: `AI Agent node "${node.data.label || node.id}" requires an assigned agent code.` });
    }
    if (nodes.length > 1 && (incoming.get(node.id) || 0) === 0 && (outgoing.get(node.id) || 0) === 0) {
      issues.push({ nodeId: node.id, severity: 'warning', message: `Node "${node.data.label || node.id}" is disconnected from the graph.` });
    }
  }
  return issues;
}

export function WorkflowCanvas({
  nodes,
  edges,
  onNodesChange,
  onEdgesChange,
  onConnect,
  onSelectNode,
  readOnly = false,
}: {
  nodes: ApexFlowNode[];
  edges: Edge[];
  onNodesChange?: OnNodesChange<ApexFlowNode>;
  onEdgesChange?: OnEdgesChange;
  onConnect?: (params: Connection) => void;
  onSelectNode?: (nodeId: string | null) => void;
  readOnly?: boolean;
}) {
  const memoNodeTypes = useMemo(() => nodeTypes, []);

  return (
    <div className="h-[540px] w-full rounded-[10px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] overflow-hidden">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={memoNodeTypes}
        onNodesChange={readOnly ? undefined : onNodesChange}
        onEdgesChange={readOnly ? undefined : onEdgesChange}
        onConnect={readOnly ? undefined : onConnect}
        onNodeClick={(_, node) => onSelectNode?.(node.id)}
        onPaneClick={() => onSelectNode?.(null)}
        fitView
        defaultEdgeOptions={{
          style: { stroke: '#7C8CFF', strokeWidth: 1.5 },
        }}
      >
        <Background variant={BackgroundVariant.Dots} color="var(--border-primary)" gap={20} size={1} />
        <Controls />
        <MiniMap
          nodeColor={() => '#7C8CFF'}
          maskColor="rgba(9, 11, 16, 0.7)"
          style={{ background: 'var(--bg-card)' }}
        />
      </ReactFlow>
    </div>
  );
}
