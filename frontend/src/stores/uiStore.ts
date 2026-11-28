import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type NavRouteId =
  | 'dashboard'
  | 'projects'
  | 'repositories'
  | 'agents'
  | 'workflows'
  | 'executions'
  | 'code-reviews'
  | 'testing'
  | 'security'
  | 'evaluations'
  | 'evidence'
  | 'deployments'
  | 'incidents'
  | 'observability'
  | 'traces'
  | 'approvals'
  | 'costs'
  | 'audit'
  | 'docs'
  | 'help'
  | 'settings';

export type ThemeMode = 'dark' | 'light';

export interface ToastItem {
  id: string;
  tone: 'success' | 'error' | 'warning' | 'info';
  title: string;
  description?: string;
}

interface UiState {
  activeRoute: NavRouteId;
  sidebarCollapsed: boolean;
  mobileNavOpen: boolean;
  theme: ThemeMode;
  selectedProjectId: string;
  commandPaletteOpen: boolean;
  toasts: ToastItem[];
  setActiveRoute: (route: NavRouteId) => void;
  toggleSidebar: () => void;
  setMobileNavOpen: (open: boolean) => void;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setSelectedProjectId: (projectId: string) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
}

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      activeRoute: 'dashboard',
      sidebarCollapsed: false,
      mobileNavOpen: false,
      theme: 'dark',
      selectedProjectId: '',
      commandPaletteOpen: false,
      toasts: [],
      setActiveRoute: (activeRoute) => set({ activeRoute, mobileNavOpen: false }),
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      setMobileNavOpen: (mobileNavOpen) => set({ mobileNavOpen }),
      setTheme: (theme) => set({ theme }),
      toggleTheme: () => set((s) => ({ theme: s.theme === 'dark' ? 'light' : 'dark' })),
      setSelectedProjectId: (selectedProjectId) => set({ selectedProjectId }),
      setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),
      pushToast: (toast) => {
        const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        set((s) => ({ toasts: [...s.toasts.slice(-3), { ...toast, id }] }));
        setTimeout(() => {
          set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
        }, 4200);
      },
      dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
    }),
    {
      name: 'apex-ai-ui-v2',
      partialize: (state) => ({
        sidebarCollapsed: state.sidebarCollapsed,
        theme: state.theme,
        selectedProjectId: state.selectedProjectId,
      }),
    }
  )
);
