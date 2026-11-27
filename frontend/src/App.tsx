import React, { Suspense, lazy, useState } from 'react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import {
  Activity,
  BarChart3,
  Bot,
  CheckSquare,
  ClipboardCheck,
  Cpu,
  FileCode2,
  FileSearch,
  FlaskConical,
  GitBranch,
  LayoutDashboard,
  LogOut,
  Menu,
  Rocket,
  ScrollText,
  Search,
  Server,
  Settings,
  ShieldAlert,
  Siren,
  Workflow,
  X,
} from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { api } from '@/api/client';
import type { OverviewMetrics } from '@/types/apex';
import { AuthScreen } from '@/pages/AuthScreen';
import { ErrorBoundary } from '@/components/ErrorBoundary';

// Route-level React.lazy code splitting across section bundles
const OverviewSection = lazy(() => import('@/pages/sections/CoreSections').then((m) => ({ default: m.OverviewSection })));
const AgentManagementSection = lazy(() => import('@/pages/sections/CoreSections').then((m) => ({ default: m.AgentManagementSection })));
const RepositoryManagementSection = lazy(() => import('@/pages/sections/CoreSections').then((m) => ({ default: m.RepositoryManagementSection })));
const WorkflowBuilderSection = lazy(() => import('@/pages/sections/CoreSections').then((m) => ({ default: m.WorkflowBuilderSection })));
const ExecutionMonitorSection = lazy(() => import('@/pages/sections/CoreSections').then((m) => ({ default: m.ExecutionMonitorSection })));

const CodeReviewSection = lazy(() => import('@/pages/sections/VerificationSections').then((m) => ({ default: m.CodeReviewSection })));
const TestResultsSection = lazy(() => import('@/pages/sections/VerificationSections').then((m) => ({ default: m.TestResultsSection })));
const SecurityCenterSection = lazy(() => import('@/pages/sections/VerificationSections').then((m) => ({ default: m.SecurityCenterSection })));
const DeploymentCenterSection = lazy(() => import('@/pages/sections/VerificationSections').then((m) => ({ default: m.DeploymentCenterSection })));
const IncidentManagementSection = lazy(() => import('@/pages/sections/VerificationSections').then((m) => ({ default: m.IncidentManagementSection })));

const ApprovalCenterSection = lazy(() => import('@/pages/sections/GovernanceSections').then((m) => ({ default: m.ApprovalCenterSection })));
const EvaluationCenterSection = lazy(() => import('@/pages/sections/GovernanceSections').then((m) => ({ default: m.EvaluationCenterSection })));
const TraceExplorerSection = lazy(() => import('@/pages/sections/GovernanceSections').then((m) => ({ default: m.TraceExplorerSection })));
const CostAnalyticsSection = lazy(() => import('@/pages/sections/GovernanceSections').then((m) => ({ default: m.CostAnalyticsSection })));
const AuditLogsSection = lazy(() => import('@/pages/sections/GovernanceSections').then((m) => ({ default: m.AuditLogsSection })));
const SettingsSection = lazy(() => import('@/pages/sections/GovernanceSections').then((m) => ({ default: m.SettingsSection })));

const EvidenceCenterSection = lazy(() => import('@/pages/sections/EnterpriseSections').then((m) => ({ default: m.EvidenceCenterSection })));
const RagExplorerSection = lazy(() => import('@/pages/sections/EnterpriseSections').then((m) => ({ default: m.RagExplorerSection })));
const SystemHealthSection = lazy(() => import('@/pages/sections/EnterpriseSections').then((m) => ({ default: m.SystemHealthSection })));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 3000 },
  },
});

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, group: 'Platform' },
  { id: 'agents', label: 'Agent Management', icon: Bot, group: 'Platform' },
  { id: 'repositories', label: 'Repository Management', icon: GitBranch, group: 'Platform' },
  { id: 'rag', label: 'RAG Explorer', icon: Search, group: 'Platform' },
  { id: 'workflows', label: 'Workflow Builder', icon: Workflow, group: 'Engineering' },
  { id: 'executions', label: 'Execution Monitor', icon: Activity, group: 'Engineering' },
  { id: 'code-review', label: 'Code Review', icon: FileCode2, group: 'Engineering' },
  { id: 'tests', label: 'Test Results', icon: FlaskConical, group: 'Verification' },
  { id: 'security', label: 'Security Center', icon: ShieldAlert, group: 'Verification' },
  { id: 'evaluations', label: 'Evaluation Center', icon: CheckSquare, group: 'Verification' },
  { id: 'evidence', label: 'Evidence Center', icon: ClipboardCheck, group: 'Verification' },
  { id: 'approvals', label: 'Approval Center', icon: ShieldAlert, group: 'Governance' },
  { id: 'deployments', label: 'Deployment Center', icon: Rocket, group: 'Operations' },
  { id: 'incidents', label: 'Incident Management', icon: Siren, group: 'Operations' },
  { id: 'health', label: 'System Health', icon: Server, group: 'Operations' },
  { id: 'traces', label: 'Trace Explorer', icon: FileSearch, group: 'Observability' },
  { id: 'costs', label: 'Cost Analytics', icon: BarChart3, group: 'Observability' },
  { id: 'audit', label: 'Audit Logs', icon: ScrollText, group: 'Governance' },
  { id: 'settings', label: 'Settings', icon: Settings, group: 'Governance' },
];

function ModuleSkeleton() {
  return (
    <div className="space-y-4 animate-pulse">
      <div className="h-8 w-64 rounded-lg bg-slate-200" />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="h-28 rounded-2xl bg-white border border-slate-200" />
        <div className="h-28 rounded-2xl bg-white border border-slate-200" />
        <div className="h-28 rounded-2xl bg-white border border-slate-200" />
      </div>
      <div className="h-64 rounded-2xl bg-white border border-slate-200" />
    </div>
  );
}

function DashboardShell() {
  const { user, organizationName, clearAuth } = useAuthStore();
  const [activeTab, setActiveTab] = useState('overview');
  const [mobileOpen, setMobileOpen] = useState(false);

  const overview = useQuery({
    queryKey: ['overview'],
    queryFn: () => api.get<OverviewMetrics>('/api/v1/analytics/overview'),
    refetchInterval: 10000,
  });

  const pendingApprovals = overview.data?.awaitingApprovalCount || 0;

  const renderSection = () => {
    switch (activeTab) {
      case 'overview': return <OverviewSection onNavigate={setActiveTab} />;
      case 'agents': return <AgentManagementSection />;
      case 'repositories': return <RepositoryManagementSection />;
      case 'rag': return <RagExplorerSection />;
      case 'workflows': return <WorkflowBuilderSection />;
      case 'executions': return <ExecutionMonitorSection />;
      case 'code-review': return <CodeReviewSection />;
      case 'tests': return <TestResultsSection />;
      case 'security': return <SecurityCenterSection />;
      case 'evaluations': return <EvaluationCenterSection />;
      case 'evidence': return <EvidenceCenterSection />;
      case 'deployments': return <DeploymentCenterSection />;
      case 'incidents': return <IncidentManagementSection />;
      case 'health': return <SystemHealthSection />;
      case 'traces': return <TraceExplorerSection />;
      case 'costs': return <CostAnalyticsSection />;
      case 'approvals': return <ApprovalCenterSection />;
      case 'audit': return <AuditLogsSection />;
      case 'settings': return <SettingsSection />;
      default: return <OverviewSection onNavigate={setActiveTab} />;
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#0F172A] flex">
      <aside
        className={`${
          mobileOpen ? 'fixed inset-y-0 left-0 z-50 flex shadow-xl' : 'hidden md:flex'
        } w-64 shrink-0 flex-col border-r border-slate-200/90 bg-white`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200/90">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-[#0F172A] text-emerald-300 flex items-center justify-center ring-1 ring-emerald-500/30">
              <Cpu className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-semibold tracking-tight text-[#0F172A]">APEX AI</div>
              <div className="text-[10px] font-mono text-slate-500 truncate max-w-[140px]">
                {organizationName || 'Control Plane'}
              </div>
            </div>
          </div>
          <button type="button" onClick={() => setMobileOpen(false)} className="md:hidden text-slate-500 hover:text-[#0F172A]">
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                type="button"
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0F172A] text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-[#0F172A]'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-emerald-300' : 'text-slate-400'}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'approvals' && pendingApprovals > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-[#0F172A] font-mono text-[10px] font-bold">
                    {pendingApprovals}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200/90 flex items-center justify-between gap-2 bg-[#F7F8FA]">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#0F172A] truncate">{user?.fullName}</div>
            <div className="text-[10px] font-mono text-slate-500">{user?.role}</div>
          </div>
          <button
            type="button"
            onClick={clearAuth}
            title="Sign out"
            className="p-2 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-white border border-transparent hover:border-slate-200 cursor-pointer transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 border-b border-slate-200/90 px-4 sm:px-6 flex items-center justify-between bg-white/95 backdrop-blur-md sticky top-0 z-20">
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => setMobileOpen(true)} className="md:hidden text-slate-700">
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-xs font-mono text-slate-400">
              APEX AI / <span className="text-[#0F172A] font-semibold">{NAV_ITEMS.find((i) => i.id === activeTab)?.label}</span>
            </span>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-mono text-slate-500">
            <span className="hidden sm:inline">19-Module Enterprise Console</span>
            <span className="px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
              CONTROLLED AUTONOMY
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <ErrorBoundary key={activeTab}>
            <Suspense fallback={<ModuleSkeleton />}>{renderSection()}</Suspense>
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  const accessToken = useAuthStore((s) => s.accessToken);
  return (
    <QueryClientProvider client={queryClient}>
      {accessToken ? <DashboardShell /> : <AuthScreen />}
    </QueryClientProvider>
  );
}
