import { useAuthStore } from '@/stores/authStore';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  error: { code: string; message: string; fieldErrors?: Record<string, string> | null } | null;
  traceId: string;
}

export interface PagePayload<T> {
  items: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  hasNext: boolean;
}

async function rawRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { accessToken, clearAuth } = useAuthStore.getState();
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (res.status === 401 && !path.includes('/auth/')) {
    clearAuth();
    throw new Error('Session expired. Please sign in again.');
  }
  if (res.status === 204) {
    return undefined as T;
  }

  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const msg =
      json?.error?.message ||
      json?.detail ||
      json?.message ||
      `HTTP ${res.status}`;
    const trace = json?.traceId ? ` [trace: ${json.traceId}]` : '';
    throw new Error(`${msg}${trace}`);
  }

  // Unwrap standard Phase 1 ApiResponse<T> envelope cleanly
  if (json && typeof json === 'object' && 'success' in json && 'data' in json) {
    const data = json.data;
    if (data && typeof data === 'object' && Array.isArray(data.items) && 'totalElements' in data) {
      return data.items as T;
    }
    return data as T;
  }
  return json as T;
}

export const api = {
  get: <T>(path: string) => rawRequest<T>(path),
  post: <T>(path: string, body?: unknown, extraHeaders?: Record<string, string>) =>
    rawRequest<T>(path, {
      method: 'POST',
      body: body !== undefined ? JSON.stringify(body) : undefined,
      headers: extraHeaders,
    }),
  put: <T>(path: string, body?: unknown) =>
    rawRequest<T>(path, { method: 'PUT', body: JSON.stringify(body) }),
  patch: <T>(path: string, body?: unknown) =>
    rawRequest<T>(path, { method: 'PATCH', body: JSON.stringify(body) }),
  delete: <T>(path: string) => rawRequest<T>(path, { method: 'DELETE' }),
};
