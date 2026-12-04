export type OrgRole = 'OWNER' | 'ADMIN' | 'REVIEWER' | 'DEVELOPER' | 'ENGINEER' | 'VIEWER';

export interface CurrentUser {
  userId: string;
  email: string;
  fullName: string;
  organizationId: string;
  role: OrgRole;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  user: CurrentUser;
  organizationName: string;
}

export interface Project {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  description?: string;
  defaultBranch: string;
  monthlyBudgetUsd: number;
  createdAt: string;
}

export interface Repository {
  id: string;
  projectId: string;
  provider: string;
  owner: string;
  name: string;
  fullName: string;
  cloneUrl: string;
  defaultBranch: string;
  accessScope: string;
  lastIndexedAt?: string;
  lastIndexedCommitSha?: string;
  indexedChunkCount: number;
  status: string;
}

export interface AgentConfig {
  id: string;
  agentId: string;
  version: number;
  modelProvider: string;
  modelName: string;
  temperature: number;
  maxTokens: number;
  maxToolCalls: number;
  maxIterations: number;
  timeoutSeconds: number;
  systemPrompt: string;
  promptHash: string;
  allowedToolsJson: string;
  active: boolean;
  createdAt: string;
}

export interface AgentSummary {
  agent: {
    id: string;
    code: string;
    name: string;
    department: string;
    description: string;
    status: string;
  };
  activeConfig: AgentConfig | null;
  configVersions: number;
}

export interface WorkflowDef {
  id: string;
  projectId: string;
  name: string;
  description?: string;
  version: number;
  definitionGraphJson: string;
  triggerType: string;
  active: boolean;
  updatedAt: string;
}

export interface WorkflowExecution {
  id: string;
  workflowId: string;
  projectId: string;
  repositoryId?: string;
  idempotencyKey: string;
  userRequest: string;
  currentStage: string;
  status: string;
  langgraphThreadId: string;
  budgetUsd: number;
  spentUsd: number;
  tokenBudget: number;
  tokensUsed: number;
  retryCount: number;
  traceId?: string;
  generatedDiffJson?: string;
  startedAt?: string;
  completedAt?: string;
  errorMessage?: string;
  createdAt: string;
}

export interface ApprovalRecord {
  id: string;
  executionId: string;
  actionType: string;
  riskLevel: string;
  status: string;
  summary: string;
  diffOrPlanPayloadJson?: string;
  requestedByAgentCode?: string;
  decisionComment?: string;
  expiresAt: string;
  decidedAt?: string;
  createdAt: string;
}

export interface TestExecution {
  id: string;
  executionId: string;
  commitSha?: string;
  suiteType: string;
  sandboxContainerId?: string;
  commandExecuted: string;
  status: string;
  totalTests: number;
  passedTests: number;
  failedTests: number;
  skippedTests: number;
  lineCoveragePct?: number;
  branchCoveragePct?: number;
  durationMs?: number;
  stdoutTail?: string;
  createdAt: string;
}

export interface SecurityFinding {
  id: string;
  executionId: string;
  scanner: string;
  ruleId: string;
  severity: string;
  category: string;
  filePath?: string;
  lineNumber?: number;
  title: string;
  description?: string;
  remediation?: string;
  status: string;
  createdAt: string;
}

export interface EvaluationResult {
  id: string;
  executionId: string;
  datasetName: string;
  evaluatorType: string;
  metricName: string;
  score: number;
  threshold: number;
  passed: boolean;
  reasoning?: string;
  baselineScore?: number;
  regressionDetected: boolean;
  latencyMs?: number;
  costUsd?: number;
  createdAt: string;
}

export interface DeploymentRecord {
  id: string;
  projectId: string;
  executionId?: string;
  approvalId?: string;
  environment: string;
  imageTag: string;
  commitSha?: string;
  prNumber?: number;
  prUrl?: string;
  status: string;
  healthCheckUrl?: string;
  deployedBy?: string;
  createdAt: string;
}

export interface IncidentRecord {
  id: string;
  projectId: string;
  deploymentId?: string;
  severity: string;
  status: string;
  title: string;
  description?: string;
  affectedService?: string;
  source?: 'MANUAL' | 'API' | 'SAMPLE' | string;
  traceId?: string;
  evidenceJson?: string;
  rcaAnalysisJson?: string;
  impactAnalysisJson?: string;
  fixProposalJson?: string;
  verificationReportJson?: string;
  safetyReportJson?: string;
  releasePlanJson?: string;
  correlatedCommitSha?: string;
  rootCauseHypothesis?: string;
  matchedRunbookRefsJson?: string;
  recommendedActionsJson?: string;
  detectedAt: string;
  resolvedAt?: string;
}

export interface IncidentTimelineEvent {
  id: string;
  incidentId: string;
  eventType: string;
  actorType: string;
  actorId?: string;
  summary: string;
  metadataJson: string;
  occurredAt: string;
}

export interface IncidentDetail {
  incident: IncidentRecord;
  timeline: IncidentTimelineEvent[];
  linkedDeployment?: DeploymentRecord | null;
  observabilityContext: Record<string, string | number | boolean | null>;
}

export interface AuditEvent {
  id: string;
  actorType: string;
  actorId: string;
  action: string;
  resourceType: string;
  resourceId: string;
  traceId?: string;
  metadataRedactedJson: string;
  outcome: string;
  createdAt: string;
}

export interface OverviewMetrics {
  totalProjects: number;
  connectedRepositories: number;
  totalExecutions: number;
  runningExecutions: number;
  awaitingApprovalCount: number;
  succeededExecutions: number;
  failedExecutions: number;
  openIncidents: number;
  totalTokensUsed: number;
  totalSpentUsd: number;
  averageEvaluationScore: number;
  blockingSecurityFindings: number;
}

export type EvidenceStatus =
  | 'PASSED'
  | 'FAILED'
  | 'NEEDS_REVIEW'
  | 'NOT_EXECUTED'
  | 'NOT_CONFIGURED'
  | 'UNAVAILABLE';

export interface EvidenceItem {
  id: string;
  category: string;
  title: string;
  status: EvidenceStatus;
  summary: string;
  artifactRef: string;
  verifiedBy: string;
  timestamp: string;
}

export interface ResilienceSnapshot {
  circuitBreakerState: string;
  failureRatePct: number;
  bufferedCalls: number;
  failedCalls: number;
  bulkheadAvailableCalls: number;
  bulkheadMaxConcurrentCalls: number;
}

export interface EvidencePack {
  generatedAt: string;
  organizationId: string;
  stateCounts: Record<EvidenceStatus, number>;
  liveChecks: EvidenceItem[];
  recordedArtifacts: EvidenceItem[];
  resilience: ResilienceSnapshot;
}

export interface HealthSnapshot {
  service: string;
  status: string;
  database: string;
  aiEngineReachable: boolean;
  resilience?: ResilienceSnapshot;
  timestamp: string;
}

export interface DeadLetterItem {
  id: string;
  topic: string;
  aggregateKey: string;
  failureReason: string;
  retryCount: number;
  replayedAt: string;
  createdAt: string;
}

export interface RagCitation {
  file_path: string;
  line_start: number;
  line_end: number;
  commit_sha: string;
  score: number;
  snippet: string;
  verified: boolean;
}

export interface ExecutionStreamEvent {
  event: string;
  data: Record<string, unknown>;
}
