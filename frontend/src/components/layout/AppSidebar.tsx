import React from 'react';
import * as Tooltip from '@radix-ui/react-tooltip';
import {
  Activity,
  BarChart3,
  BookOpen,
  Bot,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileCode2,
  FileSearch,
  FlaskConical,
  FolderKanban,
  GitBranch,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Rocket,
  ScrollText,
  Server,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Workflow,
  X,
} from 'lucide-react';
import { clsx } from 'clsx';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore, type NavRouteId } from '@/stores/uiStore';
import type { Project } from '@/types/apex';

export interface NavItemDef {
  id: NavRouteId;
  label: string;
  group: 'OVERVIEW' | 'ENGINEERING' | 'QUALITY & SECURITY' | 'OPERATIONS' | 'MANAGEMENT' | 'BOTTOM';
  icon: React.ComponentType<{ className?: string }>;
}

export const NAV_SECTIONS: Array<{
  title: 'OVERVIEW' | 'ENGINEERING' | 'QUALITY & SECURITY' | 'OPERATIONS' | 'MANAGEMENT';
  items: NavItemDef[];
}> = [
  {
    title: 'OVERVIEW',
    items: [{ id: 'dashboard', label: 'Dashboard', group: 'OVERVIEW', icon: LayoutDashboard }],
  },
  {
    title: 'ENGINEERING',
    items: [
      { id: 'projects', label: 'Projects', group: 'ENGINEERING', icon: FolderKanban },
      { id: 'repositories', label: 'Repositories', group: 'ENGINEERING', icon: GitBranch },
      { id: 'agents', label: 'AI Agents', group: 'ENGINEERING', icon: Bot },
      { id: 'workflows', label: 'Workflows', group: 'ENGINEERING', icon: Workflow },
      { id: 'executions', label: 'Executions', group: 'ENGINEERING', icon: Activity },
      { id: 'code-reviews', label: 'Code Reviews', group: 'ENGINEERING', icon: FileCode2 },
    ],
  },
  {
    title: 'QUALITY & SECURITY',
    items: [
      { id: 'testing', label: 'Testing Center', group: 'QUALITY & SECURITY', icon: FlaskConical },
      { id: 'security', label: 'Security Center', group: 'QUALITY & SECURITY', icon: ShieldAlert },
      { id: 'evaluations', label: 'Evaluations', group: 'QUALITY & SECURITY', icon: CheckSquare },
      { id: 'evidence', label: 'Evidence Center', group: 'QUALITY & SECURITY', icon: ClipboardCheck },
    ],
  },
  {
    title: 'OPERATIONS',
    items: [
      { id: 'deployments', label: 'Deployments', group: 'OPERATIONS', icon: Rocket },
      { id: 'incidents', label: 'Incidents', group: 'OPERATIONS', icon: Siren },
      { id: 'observability', label: 'Observability', group: 'OPERATIONS', icon: Server },
      { id: 'traces', label: 'Trace Explorer', group: 'OPERATIONS', icon: FileSearch },
    ],
  },
  {
    title: 'MANAGEMENT',
    items: [
      { id: 'approvals', label: 'Approvals', group: 'MANAGEMENT', icon: ShieldCheck },
      { id: 'costs', label: 'Cost Analytics', group: 'MANAGEMENT', icon: BarChart3 },
      { id: 'audit', label: 'Audit Logs', group: 'MANAGEMENT', icon: ScrollText },
    ],
  },
];

export const BOTTOM_NAV_ITEMS: NavItemDef[] = [
  { id: 'docs', label: 'Documentation', group: 'BOTTOM', icon: BookOpen },
  { id: 'help', label: 'Help', group: 'BOTTOM', icon: HelpCircle },
  { id: 'settings', label: 'Settings', group: 'BOTTOM', icon: Settings },
];

export const ALL_NAV_ITEMS: NavItemDef[] = [
  ...NAV_SECTIONS.flatMap((s) => s.items),
  ...BOTTOM_NAV_ITEMS,
];

function ApexMark() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
      <rect x="1.5" y="1.5" width="21" height="21" rx="6" fill="#171C26" stroke="#242B37" strokeWidth="1.2" />
      <path d="M12 5.5L17.5 17H14.8L12 11.1L9.2 17H6.5L12 5.5Z" fill="#7C8CFF" />
      <circle cx="12" cy="15.8" r="1.4" fill="#35B779" />
    </svg>
  );
}

export function AppSidebar({
  projects,
  pendingApprovals,
  openIncidents,
}: {
  projects: Project[];
  pendingApprovals: number;
  openIncidents: number;
}) {
  const { user, organizationName, clearAuth } = useAuthStore();
  const {
    activeRoute,
    setActiveRoute,
    sidebarCollapsed,
    toggleSidebar,
    mobileNavOpen,
    setMobileNavOpen,
    selectedProjectId,
    setSelectedProjectId,
  } = useUiStore();

  const initials = (user?.fullName || user?.email || 'AP')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  const renderSidebarBody = (collapsed: boolean) => (
    <div className="flex flex-col h-full bg-[var(--bg-sidebar)] border-r border-[var(--border-secondary)]">
      {/* TOP: Logo + Product Name + Collapse Control */}
      <div className="h-14 px-3 flex items-center justify-between border-b border-[var(--border-secondary)] shrink-0">
        <button
          type="button"
          onClick={() => setActiveRoute('dashboard')}
          className="flex items-center gap-2.5 min-w-0 cursor-pointer"
          title="APEX AI Overview"
        >
          <ApexMark />
          {!collapsed && (
            <div className="text-left min-w-0">
              <div className="text-[13.5px] font-semibold tracking-[-0.02em] text-[var(--text-primary)] leading-none">
                APEX AI
              </div>
              <div className="text-[10.5px] text-[var(--text-muted)] truncate mt-0.5 max-w-[130px]">
                {organizationName || 'Workspace'}
              </div>
            </div>
          )}
        </button>

        <button
          type="button"
          onClick={toggleSidebar}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden lg:inline-flex p-1.5 rounded-[7px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
        >
          {collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 rounded-[7px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Workspace / Project Selector */}
      {!collapsed && (
        <div className="px-3 py-2.5 border-b border-[var(--border-secondary)] shrink-0">
          <label htmlFor="workspace-project-select" className="sr-only">
            Active workspace project
          </label>
          <select
            id="workspace-project-select"
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            className="w-full h-8 px-2.5 rounded-[7px] border border-[var(--border-primary)] bg-[var(--bg-card)] text-[12px] text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
          >
            <option value="">All Projects ({projects.length})</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* MAIN NAVIGATION */}
      <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-4" aria-label="Main navigation">
        {NAV_SECTIONS.map((section) => (
          <div key={section.title} className="space-y-0.5">
            {!collapsed && (
              <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                {section.title}
              </div>
            )}
            {section.items.map((item) => {
              const Icon = item.icon;
              const active = activeRoute === item.id;
              const badgeCount =
                item.id === 'approvals'
                  ? pendingApprovals
                  : item.id === 'incidents'
                  ? openIncidents
                  : 0;

              const button = (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveRoute(item.id)}
                  aria-current={active ? 'page' : undefined}
                  aria-label={collapsed ? item.label : undefined}
                  className={clsx(
                    'w-full flex items-center rounded-[7px] text-[13px] transition-colors cursor-pointer',
                    collapsed ? 'justify-center px-0 py-2 relative' : 'justify-between px-2.5 py-1.5 gap-2',
                    active
                      ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] font-medium'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card)]'
                  )}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={clsx(
                        'w-4 h-4 shrink-0',
                        active ? 'text-[var(--accent-primary)]' : 'text-[var(--text-muted)]'
                      )}
                    />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </span>

                  {badgeCount > 0 && !collapsed && (
                    <span
                      className={clsx(
                        'px-1.5 py-0.5 rounded-[5px] text-[10px] font-mono font-semibold tabular-nums',
                        item.id === 'approvals'
                          ? 'bg-[var(--semantic-warning-soft)] text-[var(--semantic-warning)]'
                          : 'bg-[var(--semantic-error-soft)] text-[var(--semantic-error)]'
                      )}
                    >
                      {badgeCount}
                    </span>
                  )}

                  {badgeCount > 0 && collapsed && (
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-[var(--semantic-warning)] absolute top-1.5 right-2.5"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );

              if (!collapsed) return button;

              return (
                <Tooltip.Root key={item.id} delayDuration={150}>
                  <Tooltip.Trigger asChild>{button}</Tooltip.Trigger>
                  <Tooltip.Portal>
                    <Tooltip.Content
                      side="right"
                      sideOffset={8}
                      className="z-50 px-2.5 py-1 rounded-[6px] border border-[var(--border-primary)] bg-[var(--bg-elevated)] text-[12px] text-[var(--text-primary)] shadow-md"
                    >
                      {item.label}
                    </Tooltip.Content>
                  </Tooltip.Portal>
                </Tooltip.Root>
              );
            })}
          </div>
        ))}
      </nav>

      {/* BOTTOM NAVIGATION & USER PROFILE */}
      <div className="px-2 py-2.5 border-t border-[var(--border-secondary)] space-y-0.5 shrink-0">
        {BOTTOM_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeRoute === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveRoute(item.id)}
              title={collapsed ? item.label : undefined}
              className={clsx(
                'w-full flex items-center rounded-[7px] text-[12.5px] transition-colors cursor-pointer',
                collapsed ? 'justify-center px-0 py-2' : 'gap-2.5 px-2.5 py-1.5',
                active
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] font-medium'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card)]'
              )}
            >
              <Icon className="w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]" />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}

        <div
          className={clsx(
            'mt-2 pt-2 border-t border-[var(--border-secondary)] flex items-center',
            collapsed ? 'justify-center' : 'justify-between gap-2 px-1.5'
          )}
        >
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-[7px] border border-[var(--border-primary)] bg-[var(--bg-elevated)] text-[11px] font-semibold text-[var(--text-primary)] flex items-center justify-center shrink-0">
              {initials}
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="text-[12px] font-medium text-[var(--text-primary)] truncate">
                  {user?.fullName || 'Engineer'}
                </div>
                <div className="text-[10.5px] font-mono text-[var(--text-muted)] truncate">
                  {user?.role || 'MEMBER'}
                </div>
              </div>
            )}
          </div>
          {!collapsed && (
            <button
              type="button"
              onClick={clearAuth}
              title="Sign out"
              aria-label="Sign out"
              className="p-1.5 rounded-[7px] text-[var(--text-muted)] hover:text-[var(--semantic-error)] hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <Tooltip.Provider>
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={clsx(
          'hidden lg:block shrink-0 sticky top-0 h-screen transition-[width] duration-200',
          sidebarCollapsed ? 'w-[68px]' : 'w-[240px]'
        )}
      >
        {renderSidebarBody(sidebarCollapsed)}
      </aside>

      {/* Tablet / Mobile Drawer */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex bg-black/60 backdrop-blur-[1px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileNavOpen(false);
          }}
        >
          <aside className="w-[248px] h-full">{renderSidebarBody(false)}</aside>
        </div>
      )}
    </Tooltip.Provider>
  );
}
