import { useAuthStore } from '@/stores/authStore';
import type { ExecutionStreamEvent } from '@/types/apex';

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

  // Unwrap standard ApiResponse<T> envelope cleanly
  if (json && typeof json === 'object' && 'success' in json && 'data' in json) {
    const data = json.data;
    if (data && typeof data === 'object' && Array.isArray(data.items) && 'totalElements' in data) {
      return data.items as T;
    }
    return data as T;
  }
  return json as T;
}

/**
 * Real authenticated Server-Sent Events (SSE) consumer for `/api/v1/executions/{id}/stream`
 * using Fetch ReadableStream (supports Authorization Bearer header) with automatic reconnect.
 */
export function subscribeExecutionStream(
  executionId: string,
  onEvent: (evt: ExecutionStreamEvent) => void,
  onStatusChange?: (status: 'connecting' | 'connected' | 'reconnecting' | 'closed') => void
): () => void {
  let controller = new AbortController();
  let stopped = false;
  let attempt = 0;
  let lastEventId = '';
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  const scheduleReconnect = () => {
    if (stopped) return;
    attempt += 1;
    onStatusChange?.('reconnecting');
    const delayMs = Math.min(15000, 1000 * 2 ** Math.min(attempt - 1, 4));
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      void connect();
    }, delayMs);
  };

  const connect = async () => {
    if (stopped) return;
    controller = new AbortController();
    onStatusChange?.(attempt === 0 ? 'connecting' : 'reconnecting');
    const { accessToken } = useAuthStore.getState();
    try {
      const res = await fetch(`${API_BASE}/api/v1/executions/${executionId}/stream`, {
        headers: {
          Accept: 'text/event-stream',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          ...(lastEventId ? { 'Last-Event-ID': lastEventId } : {}),
        },
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        throw new Error(`SSE HTTP ${res.status}`);
      }
      attempt = 0;
      onStatusChange?.('connected');
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let currentEvent = 'message';

      while (!stopped) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (line.startsWith('id:')) {
            lastEventId = line.slice(3).trim();
          } else if (line.startsWith('event:')) {
            currentEvent = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            const raw = line.slice(5).trim();
            if (!raw) continue;
            try {
              onEvent({ event: currentEvent, data: JSON.parse(raw) as Record<string, unknown> });
            } catch {
              onEvent({ event: currentEvent, data: { raw } });
            }
          }
        }
      }
      // Server closed the SSE stream cleanly (e.g. proxy timeout or pod rollover): reconnect cleanly
      if (!stopped) {
        scheduleReconnect();
      }
    } catch {
      if (!stopped) {
        scheduleReconnect();
      }
    }
  };

  void connect();
  return () => {
    stopped = true;
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    controller.abort();
    onStatusChange?.('closed');
  };
}

export async function downloadAuthenticatedJson(path: string, filename: string): Promise<void> {
  const { accessToken } = useAuthStore.getState();
  const res = await fetch(`${API_BASE}${path}`, {
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
  });
  if (!res.ok) {
    throw new Error(`Export failed with HTTP ${res.status}`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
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
