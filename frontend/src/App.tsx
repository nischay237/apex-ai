import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore, type NavRouteId } from '@/stores/uiStore';
import { api } from '@/api/client';
import type { ApprovalRecord, IncidentRecord, Project, WorkflowExecution } from '@/types/apex';
import { AuthScreen } from '@/pages/AuthScreen';
import { ApexIntroOverlay } from '@/components/ApexIntroOverlay';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { AppSidebar } from '@/components/layout/AppSidebar';
import { SearchCommand, TopNavigation } from '@/components/layout/TopNavigation';
import { LoadingSkeleton, ToastViewport } from '@/components/ui';

// Route-level code splitting across logical engineering bundles
const OverviewPage = lazy(() => import('@/pages/OverviewPage').then((m) => ({ default: m.OverviewPage })));
const ProjectsPage = lazy(() => import('@/pages/ProjectsPage').then((m) => ({ default: m.ProjectsPage })));
const RepositoriesPage = lazy(() => import('@/pages/RepositoriesPage').then((m) => ({ default: m.RepositoriesPage })));
const AgentsPage = lazy(() => import('@/pages/AgentsPage').then((m) => ({ default: m.AgentsPage })));
const WorkflowBuilderPage = lazy(() =>
  import('@/pages/WorkflowBuilderPage').then((m) => ({ default: m.WorkflowBuilderPage }))
);
const ExecutionMonitorPage = lazy(() =>
  import('@/pages/ExecutionMonitorPage').then((m) => ({ default: m.ExecutionMonitorPage }))
);
const CodeReviewPage = lazy(() => import('@/pages/CodeReviewPage').then((m) => ({ default: m.CodeReviewPage })));

const TestingCenterPage = lazy(() =>
  import('@/pages/QualitySecurityPages').then((m) => ({ default: m.TestingCenterPage }))
);
const SecurityCenterPage = lazy(() =>
  import('@/pages/QualitySecurityPages').then((m) => ({ default: m.SecurityCenterPage }))
);
const EvaluationCenterPage = lazy(() =>
  import('@/pages/QualitySecurityPages').then((m) => ({ default: m.EvaluationCenterPage }))
);
const EvidenceCenterPage = lazy(() =>
  import('@/pages/QualitySecurityPages').then((m) => ({ default: m.EvidenceCenterPage }))
);

const DeploymentsPage = lazy(() =>
  import('@/pages/OperationsPages').then((m) => ({ default: m.DeploymentsPage }))
);
const IncidentsPage = lazy(() => import('@/pages/OperationsPages').then((m) => ({ default: m.IncidentsPage })));
const ObservabilityPage = lazy(() =>
  import('@/pages/OperationsPages').then((m) => ({ default: m.ObservabilityPage }))
);
const TraceExplorerPage = lazy(() =>
  import('@/pages/OperationsPages').then((m) => ({ default: m.TraceExplorerPage }))
);

const CostAnalyticsPage = lazy(() =>
  import('@/pages/GovernancePages').then((m) => ({ default: m.CostAnalyticsPage }))
);
const ApprovalCenterPage = lazy(() =>
  import('@/pages/GovernancePages').then((m) => ({ default: m.ApprovalCenterPage }))
);
const AuditLogsPage = lazy(() => import('@/pages/GovernancePages').then((m) => ({ default: m.AuditLogsPage })));
const ArchitectureInsightsPage = lazy(() =>
  import('@/pages/GovernancePages').then((m) => ({ default: m.ArchitectureInsightsPage }))
);
const SettingsPage = lazy(() => import('@/pages/GovernancePages').then((m) => ({ default: m.SettingsPage })));

const ROUTE_TO_PATH: Record<NavRouteId, string> = {
  dashboard: '/',
  projects: '/projects',
  repositories: '/repositories',
  agents: '/agents',
  workflows: '/workflows',
  executions: '/executions',
  'code-reviews': '/code-reviews',
  testing: '/testing',
  security: '/security',
  evaluations: '/evaluations',
  evidence: '/evidence',
  deployments: '/deployments',
  incidents: '/incidents',
  observability: '/observability',
  traces: '/traces',
  approvals: '/approvals',
  costs: '/costs',
  audit: '/audit',
  docs: '/docs',
  help: '/help',
  settings: '/settings',
};

const PATH_TO_ROUTE: Record<string, NavRouteId> = Object.fromEntries(
  Object.entries(ROUTE_TO_PATH).map(([k, v]) => [v, k as NavRouteId])
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 3000 },
  },
});

function DashboardShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const { activeRoute, setActiveRoute, selectedProjectId } = useUiStore();

  // Keep React Router URL and Zustand activeRoute synchronized cleanly
  useEffect(() => {
    const matched = PATH_TO_ROUTE[location.pathname];
    if (matched && matched !== activeRoute) {
      setActiveRoute(matched);
    }
  }, [location.pathname]);

  useEffect(() => {
    const targetPath = ROUTE_TO_PATH[activeRoute] || '/';
    if (location.pathname !== targetPath) {
      navigate(targetPath);
    }
  }, [activeRoute]);

  const projects = useQuery({
    queryKey: ['projects'],
    queryFn: () => api.get<Project[]>('/api/v1/projects'),
    staleTime: 15000,
  });
  const approvals = useQuery({
    queryKey: ['approvals'],
    queryFn: () => api.get<ApprovalRecord[]>('/api/v1/approvals'),
    refetchInterval: 8000,
  });
  const incidents = useQuery({
    queryKey: ['incidents'],
    queryFn: () => api.get<IncidentRecord[]>('/api/v1/incidents'),
    refetchInterval: 10000,
  });
  const executions = useQuery({
    queryKey: ['executions'],
    queryFn: () => api.get<WorkflowExecution[]>('/api/v1/executions'),
    refetchInterval: 10000,
  });

  const projectList = projects.data || [];
  const approvalList = approvals.data || [];
  const incidentList = incidents.data || [];
  const executionList = executions.data || [];

  const pendingApprovals = approvalList.filter((a) => a.status === 'PENDING').length;
  const openIncidents = incidentList.filter((i) => i.status !== 'RESOLVED').length;
  const activeProjectName = projectList.find((p) => p.id === selectedProjectId)?.name;

  return (
    <div className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)] flex">
      <AppSidebar
        projects={projectList}
        pendingApprovals={pendingApprovals}
        openIncidents={openIncidents}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopNavigation
          activeProjectName={activeProjectName}
          approvals={approvalList}
          incidents={incidentList}
          executions={executionList}
        />

        <main className="flex-1 w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <ErrorBoundary key={location.pathname}>
            <Suspense fallback={<LoadingSkeleton rows={4} />}>
              <Routes>
                <Route path="/" element={<OverviewPage />} />
                <Route path="/projects" element={<ProjectsPage />} />
                <Route path="/repositories" element={<RepositoriesPage />} />
                <Route path="/agents" element={<AgentsPage />} />
                <Route path="/workflows" element={<WorkflowBuilderPage />} />
                <Route path="/executions" element={<ExecutionMonitorPage />} />
                <Route path="/code-reviews" element={<CodeReviewPage />} />
                <Route path="/testing" element={<TestingCenterPage />} />
                <Route path="/security" element={<SecurityCenterPage />} />
                <Route path="/evaluations" element={<EvaluationCenterPage />} />
                <Route path="/evidence" element={<EvidenceCenterPage />} />
                <Route path="/deployments" element={<DeploymentsPage />} />
                <Route path="/incidents" element={<IncidentsPage />} />
                <Route path="/observability" element={<ObservabilityPage />} />
                <Route path="/traces" element={<TraceExplorerPage />} />
                <Route path="/approvals" element={<ApprovalCenterPage />} />
                <Route path="/costs" element={<CostAnalyticsPage />} />
                <Route path="/audit" element={<AuditLogsPage />} />
                <Route path="/docs" element={<ArchitectureInsightsPage mode="docs" />} />
                <Route path="/help" element={<ArchitectureInsightsPage mode="help" />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>

      <SearchCommand projects={projectList} executions={executionList} />
      <ToastViewport />
    </div>
  );
}

export default function App() {
  const accessToken = useAuthStore((s) => s.accessToken);
  const theme = useUiStore((s) => s.theme);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  return (
    <QueryClientProvider client={queryClient}>
      <ApexIntroOverlay />
      <BrowserRouter>
        {accessToken ? <DashboardShell /> : <AuthScreen />}
      </BrowserRouter>
    </QueryClientProvider>
  );
}
