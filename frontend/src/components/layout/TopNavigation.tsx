import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  ChevronRight,
  Command,
  Menu,
  Moon,
  Search,
  ShieldAlert,
  Siren,
  Sun,
} from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore, type NavRouteId } from '@/stores/uiStore';
import { ALL_NAV_ITEMS } from './AppSidebar';
import type { ApprovalRecord, IncidentRecord, Project, WorkflowExecution } from '@/types/apex';
import { formatRelativeTime } from '@/utils/formatters';

/* ── BREADCRUMBS ───────────────────────────────────────────────────────── */
export function Breadcrumbs({ activeProjectName }: { activeProjectName?: string }) {
  const organizationName = useAuthStore((s) => s.organizationName);
  const activeRoute = useUiStore((s) => s.activeRoute);
  const item = ALL_NAV_ITEMS.find((i) => i.id === activeRoute);

  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[12.5px] min-w-0">
      <span className="hidden sm:inline text-[var(--text-muted)] truncate max-w-[140px]">
        {organizationName || 'APEX AI'}
      </span>
      {activeProjectName && (
        <>
          <ChevronRight className="hidden sm:inline w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
          <span className="hidden md:inline text-[var(--text-secondary)] truncate max-w-[150px]">
            {activeProjectName}
          </span>
        </>
      )}
      <ChevronRight className="hidden sm:inline w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
      <span className="font-medium text-[var(--text-primary)] truncate">
        {item?.label || 'Dashboard'}
      </span>
    </nav>
  );
}

/* ── NOTIFICATION CENTER ───────────────────────────────────────────────── */
export function NotificationCenter({
  approvals,
  incidents,
  executions,
}: {
  approvals: ApprovalRecord[];
  incidents: IncidentRecord[];
  executions: WorkflowExecution[];
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const setActiveRoute = useUiStore((s) => s.setActiveRoute);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  const items = useMemo(() => {
    const list: Array<{
      id: string;
      route: NavRouteId;
      tone: 'warning' | 'error';
      title: string;
      subtitle: string;
      time: string;
    }> = [];

    approvals
      .filter((a) => a.status === 'PENDING')
      .slice(0, 4)
      .forEach((a) =>
        list.push({
          id: `ap-${a.id}`,
          route: 'approvals',
          tone: 'warning',
          title: `Approval required: ${a.actionType}`,
          subtitle: a.summary,
          time: formatRelativeTime(a.createdAt),
        })
      );

    incidents
      .filter((i) => i.status !== 'RESOLVED')
      .slice(0, 3)
      .forEach((i) =>
        list.push({
          id: `inc-${i.id}`,
          route: 'incidents',
          tone: 'error',
          title: `${i.severity} Incident: ${i.title}`,
          subtitle: i.status,
          time: formatRelativeTime(i.detectedAt),
        })
      );

    executions
      .filter((e) => e.status === 'FAILED')
      .slice(0, 2)
      .forEach((e) =>
        list.push({
          id: `ex-${e.id}`,
          route: 'executions',
          tone: 'error',
          title: `Execution failed at ${e.currentStage}`,
          subtitle: e.userRequest,
          time: formatRelativeTime(e.createdAt),
        })
      );

    return list;
  }, [approvals, incidents, executions]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Notifications"
        aria-expanded={open}
        className="relative h-8 w-8 rounded-[7px] border border-[var(--border-secondary)] bg-[var(--bg-card)] hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center justify-center cursor-pointer transition-colors"
      >
        <Bell className="w-3.5 h-3.5" />
        {items.length > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[var(--semantic-warning)] text-[#090B10] text-[10px] font-mono font-bold flex items-center justify-center tabular-nums">
            {items.length}
          </span>
        )}
      </button>

      {open && (
        <div
          className="absolute right-0 mt-2 w-80 sm:w-96 rounded-[10px] border border-[var(--border-primary)] bg-[var(--bg-card)] overflow-hidden z-40"
          style={{ boxShadow: 'var(--shadow-popover)' }}
        >
          <div className="px-3.5 py-2.5 border-b border-[var(--border-secondary)] flex items-center justify-between">
            <span className="text-[12px] font-semibold text-[var(--text-primary)]">Attention Required</span>
            <span className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums">{items.length} active</span>
          </div>

          {!items.length ? (
            <div className="p-6 text-center text-[12px] text-[var(--text-muted)]">
              No pending approvals, open incidents, or failed executions.
            </div>
          ) : (
            <div className="max-h-80 overflow-y-auto divide-y divide-[var(--border-secondary)]">
              {items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveRoute(item.route);
                    setOpen(false);
                  }}
                  className="w-full text-left px-3.5 py-2.5 hover:bg-[var(--bg-elevated)] transition-colors flex items-start gap-2.5 cursor-pointer"
                >
                  {item.route === 'approvals' ? (
                    <ShieldAlert className="w-4 h-4 text-[var(--semantic-warning)] shrink-0 mt-0.5" />
                  ) : item.route === 'incidents' ? (
                    <Siren className="w-4 h-4 text-[var(--semantic-error)] shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-[var(--semantic-error)] shrink-0 mt-0.5" />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-medium text-[var(--text-primary)] truncate">
                        {item.title}
                      </span>
                      <span className="text-[10.5px] font-mono text-[var(--text-muted)] shrink-0">
                        {item.time}
                      </span>
                    </div>
                    <p className="text-[11.5px] text-[var(--text-secondary)] truncate mt-0.5">{item.subtitle}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ── SEARCH COMMAND PALETTE (Ctrl+K / Cmd+K) ───────────────────────────── */
export function SearchCommand({
  projects,
  executions,
}: {
  projects: Project[];
  executions: WorkflowExecution[];
}) {
  const { commandPaletteOpen, setCommandPaletteOpen, setActiveRoute, setSelectedProjectId, toggleTheme } =
    useUiStore();
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(!commandPaletteOpen);
      } else if (e.key === 'Escape' && commandPaletteOpen) {
        setCommandPaletteOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [commandPaletteOpen, setCommandPaletteOpen]);

  const entries = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list: Array<{ id: string; group: string; label: string; hint?: string; action: () => void }> = [];

    ALL_NAV_ITEMS.forEach((item) => {
      if (!q || item.label.toLowerCase().includes(q) || item.group.toLowerCase().includes(q)) {
        list.push({
          id: `nav-${item.id}`,
          group: 'Navigation',
          label: item.label,
          hint: item.group,
          action: () => setActiveRoute(item.id),
        });
      }
    });

    projects.forEach((p) => {
      if (!q || p.name.toLowerCase().includes(q) || p.slug.toLowerCase().includes(q)) {
        list.push({
          id: `proj-${p.id}`,
          group: 'Projects',
          label: p.name,
          hint: `branch: ${p.defaultBranch}`,
          action: () => {
            setSelectedProjectId(p.id);
            setActiveRoute('projects');
          },
        });
      }
    });

    executions.slice(0, 8).forEach((ex) => {
      if (!q || ex.userRequest.toLowerCase().includes(q) || ex.currentStage.toLowerCase().includes(q)) {
        list.push({
          id: `exec-${ex.id}`,
          group: 'Recent Executions',
          label: ex.userRequest.slice(0, 64),
          hint: ex.status,
          action: () => setActiveRoute('executions'),
        });
      }
    });

    if (!q || 'toggle theme dark light'.includes(q)) {
      list.push({
        id: 'action-theme',
        group: 'Actions',
        label: 'Toggle Dark / Light Theme',
        hint: 'Appearance',
        action: () => toggleTheme(),
      });
    }

    return list.slice(0, 14);
  }, [query, projects, executions, setActiveRoute, setSelectedProjectId, toggleTheme]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query, commandPaletteOpen]);

  if (!commandPaletteOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/65 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onClick={(e) => {
        if (e.target === e.currentTarget) setCommandPaletteOpen(false);
      }}
    >
      <div
        className="w-full max-w-xl rounded-[12px] border border-[var(--border-primary)] bg-[var(--bg-card)] overflow-hidden"
        style={{ boxShadow: 'var(--shadow-popover)' }}
      >
        <div className="px-4 py-3 border-b border-[var(--border-secondary)] flex items-center gap-2.5">
          <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIdx((i) => Math.min(entries.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && entries[activeIdx]) {
                e.preventDefault();
                entries[activeIdx].action();
                setCommandPaletteOpen(false);
                setQuery('');
              }
            }}
            placeholder="Jump to page, project, execution, or action..."
            className="flex-1 bg-transparent text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <kbd className="px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-primary)] text-[10px] font-mono text-[var(--text-muted)]">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-0.5">
          {!entries.length ? (
            <div className="py-8 text-center text-[12px] text-[var(--text-muted)]">
              No matching pages, projects, or executions.
            </div>
          ) : (
            entries.map((entry, idx) => (
              <button
                key={entry.id}
                type="button"
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => {
                  entry.action();
                  setCommandPaletteOpen(false);
                  setQuery('');
                }}
                className={`w-full text-left px-3 py-2 rounded-[7px] flex items-center justify-between gap-3 text-[13px] cursor-pointer transition-colors ${
                  idx === activeIdx
                    ? 'bg-[var(--accent-primary-soft)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
                }`}
              >
                <span className="truncate">{entry.label}</span>
                <span className="text-[11px] font-mono text-[var(--text-muted)] shrink-0">
                  {entry.hint || entry.group}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

/* ── TOP NAVIGATION BAR ────────────────────────────────────────────────── */
export function TopNavigation({
  activeProjectName,
  approvals,
  incidents,
  executions,
}: {
  activeProjectName?: string;
  approvals: ApprovalRecord[];
  incidents: IncidentRecord[];
  executions: WorkflowExecution[];
}) {
  const user = useAuthStore((s) => s.user);
  const { theme, toggleTheme, setMobileNavOpen, setCommandPaletteOpen, setActiveRoute } = useUiStore();

  const initials = (user?.fullName || user?.email || 'AP')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  return (
    <header className="h-14 border-b border-[var(--border-secondary)] bg-[var(--bg-secondary)]/90 backdrop-blur-md sticky top-0 z-30 px-4 sm:px-6 flex items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          aria-label="Open navigation menu"
          className="lg:hidden p-1.5 rounded-[7px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
        >
          <Menu className="w-4 h-4" />
        </button>
        <Breadcrumbs activeProjectName={activeProjectName} />
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setCommandPaletteOpen(true)}
          className="h-8 px-2.5 rounded-[7px] border border-[var(--border-primary)] bg-[var(--bg-card)] hover:bg-[var(--bg-elevated)] text-[12px] text-[var(--text-secondary)] inline-flex items-center gap-2 cursor-pointer transition-colors"
          aria-label="Open global search and command palette"
        >
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)]" />
          <span className="hidden sm:inline">Search or jump...</span>
          <kbd className="hidden md:inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-secondary)] text-[10px] font-mono text-[var(--text-muted)]">
            <Command className="w-2.5 h-2.5" />K
          </kbd>
        </button>

        <NotificationCenter approvals={approvals} incidents={incidents} executions={executions} />

        <button
          type="button"
          onClick={toggleTheme}
          title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          className="h-8 w-8 rounded-[7px] border border-[var(--border-secondary)] bg-[var(--bg-card)] hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center justify-center cursor-pointer transition-colors"
        >
          {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          onClick={() => setActiveRoute('settings')}
          title={user?.fullName || 'Workspace settings'}
          className="h-8 w-8 rounded-[7px] border border-[var(--border-primary)] bg-[var(--bg-elevated)] text-[11px] font-semibold text-[var(--text-primary)] inline-flex items-center justify-center cursor-pointer hover:border-[var(--accent-primary)] transition-colors"
        >
          {initials}
        </button>
      </div>
    </header>
  );
}
