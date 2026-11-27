import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AuthResponse, CurrentUser } from '@/types/apex';

interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  user: CurrentUser | null;
  organizationName: string | null;
  setAuth: (data: AuthResponse) => void;
  clearAuth: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      accessToken: null,
      refreshToken: null,
      user: null,
      organizationName: null,
      setAuth: (data) =>
        set({
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
          user: data.user,
          organizationName: data.organizationName,
        }),
      clearAuth: () =>
        set({
          accessToken: null,
          refreshToken: null,
          user: null,
          organizationName: null,
        }),
    }),
    { name: 'apex-ai-auth' }
  )
);
