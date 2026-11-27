import React, { useState } from 'react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import {
  Activity,
  BarChart3,
  Bot,
  CheckSquare,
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
import {
  AgentManagementSection,
  ExecutionMonitorSection,
  OverviewSection,
  RepositoryManagementSection,
  WorkflowBuilderSection,
} from '@/pages/sections/CoreSections';
import {
  CodeReviewSection,
  DeploymentCenterSection,
  IncidentManagementSection,
  SecurityCenterSection,
  TestResultsSection,
} from '@/pages/sections/VerificationSections';
import {
  ApprovalCenterSection,
  AuditLogsSection,
  CostAnalyticsSection,
  EvaluationCenterSection,
  SettingsSection,
  TraceExplorerSection,
} from '@/pages/sections/GovernanceSections';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 3000 },
  },
});

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, group: 'Platform' },
  { id: 'agents', label: 'Agent Management', icon: Bot, group: 'Platform' },
  { id: 'repositories', label: 'Repository Management', icon: GitBranch, group: 'Platform' },
  { id: 'workflows', label: 'Workflow Builder', icon: Workflow, group: 'Engineering' },
  { id: 'executions', label: 'Execution Monitor', icon: Activity, group: 'Engineering' },
  { id: 'code-review', label: 'Code Review', icon: FileCode2, group: 'Engineering' },
  { id: 'tests', label: 'Test Results', icon: FlaskConical, group: 'Verification' },
  { id: 'security', label: 'Security Center', icon: ShieldAlert, group: 'Verification' },
  { id: 'evaluations', label: 'Evaluation Center', icon: CheckSquare, group: 'Verification' },
  { id: 'approvals', label: 'Approval Center', icon: ShieldAlert, group: 'Governance' },
  { id: 'deployments', label: 'Deployment Center', icon: Rocket, group: 'Operations' },
  { id: 'incidents', label: 'Incident Management', icon: Siren, group: 'Operations' },
  { id: 'traces', label: 'Trace Explorer', icon: FileSearch, group: 'Observability' },
  { id: 'costs', label: 'Cost Analytics', icon: BarChart3, group: 'Observability' },
  { id: 'audit', label: 'Audit Logs', icon: ScrollText, group: 'Governance' },
  { id: 'settings', label: 'Settings', icon: Settings, group: 'Governance' },
];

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
      case 'workflows': return <WorkflowBuilderSection />;
      case 'executions': return <ExecutionMonitorSection />;
      case 'code-review': return <CodeReviewSection />;
      case 'tests': return <TestResultsSection />;
      case 'security': return <SecurityCenterSection />;
      case 'deployments': return <DeploymentCenterSection />;
      case 'incidents': return <IncidentManagementSection />;
      case 'traces': return <TraceExplorerSection />;
      case 'evaluations': return <EvaluationCenterSection />;
      case 'costs': return <CostAnalyticsSection />;
      case 'approvals': return <ApprovalCenterSection />;
      case 'audit': return <AuditLogsSection />;
      case 'settings': return <SettingsSection />;
      default: return <OverviewSection onNavigate={setActiveTab} />;
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex">
      {/* Sidebar */}
      <aside
        className={`${
          mobileOpen ? 'fixed inset-y-0 left-0 z-50 flex' : 'hidden md:flex'
        } w-64 shrink-0 flex-col border-r border-slate-800/90 bg-slate-950/95`}
      >
        <div className="h-14 px-4 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-indigo-600 flex items-center justify-center">
              <Cpu className="w-4 h-4 text-white" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight">APEX AI</div>
              <div className="text-[10px] font-mono text-slate-400 truncate max-w-[140px]">
                {organizationName || 'Control Plane'}
              </div>
            </div>
          </div>
          <button onClick={() => setMobileOpen(false)} className="md:hidden text-slate-400">
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-indigo-600/20 text-indigo-200 border border-indigo-500/30'
                    : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'approvals' && pendingApprovals > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-slate-950 font-mono text-[10px] font-bold">
                    {pendingApprovals}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-200 truncate">{user?.fullName}</div>
            <div className="text-[10px] font-mono text-slate-400">{user?.role}</div>
          </div>
          <button
            onClick={clearAuth}
            title="Sign out"
            className="p-2 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-slate-900 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 border-b border-slate-800/90 px-4 sm:px-6 flex items-center justify-between bg-slate-950/80 backdrop-blur-sm sticky top-0 z-20">
          <div className="flex items-center gap-3">
            <button onClick={() => setMobileOpen(true)} className="md:hidden text-slate-300">
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-xs font-mono text-slate-400">
              APEX AI / <span className="text-slate-100">{NAV_ITEMS.find((i) => i.id === activeTab)?.label}</span>
            </span>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-mono text-slate-400">
            <span className="hidden sm:inline">16-Module Enterprise Console</span>
            <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
              CONTROLLED AUTONOMY
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {renderSection()}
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
