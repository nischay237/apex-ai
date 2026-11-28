export type DateRangePreset = '24h' | '7d' | '30d' | 'all';

export function formatCurrency(amount: number | undefined | null, decimals = 4): string {
  const n = Number(amount ?? 0);
  if (!Number.isFinite(n)) return '$0.0000';
  return `$${n.toFixed(decimals)}`;
}

export function formatDurationMs(ms: number | undefined | null): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const secs = ms / 1000;
  if (secs < 60) return `${secs.toFixed(1)}s`;
  const mins = Math.floor(secs / 60);
  const rem = Math.round(secs % 60);
  return `${mins}m ${rem}s`;
}

export function computeExecutionDurationMs(startedAt?: string, completedAt?: string): number | null {
  if (!startedAt) return null;
  const start = Date.parse(startedAt);
  if (Number.isNaN(start)) return null;
  const end = completedAt ? Date.parse(completedAt) : Date.now();
  if (Number.isNaN(end) || end < start) return null;
  return end - start;
}

export function formatRelativeTime(iso?: string | null): string {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '—';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export function isWithinDateRange(iso: string | undefined | null, preset: DateRangePreset): boolean {
  if (preset === 'all') return true;
  if (!iso) return false;
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return false;
  const hours = preset === '24h' ? 24 : preset === '7d' ? 24 * 7 : 24 * 30;
  return Date.now() - ts <= hours * 3600 * 1000;
}

export function computeMeasuredMttrMs(
  incidents: Array<{ detectedAt?: string; resolvedAt?: string; status?: string }>
): number | null {
  const durations = incidents
    .filter((i) => i.status === 'RESOLVED' && i.detectedAt && i.resolvedAt)
    .map((i) => Date.parse(i.resolvedAt!) - Date.parse(i.detectedAt!))
    .filter((d) => Number.isFinite(d) && d >= 0);
  if (!durations.length) return null;
  return durations.reduce((acc, d) => acc + d, 0) / durations.length;
}

export function parseJsonSafe<T>(raw: string | undefined | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function useDebouncedValue<T>(value: T, delayMs = 200): T {
  const [debounced, setDebounced] = React.useState(value);
  React.useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

import React from 'react';
