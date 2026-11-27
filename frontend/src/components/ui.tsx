import React from 'react';
import { clsx } from 'clsx';
import { Loader2, AlertTriangle, Inbox } from 'lucide-react';

export function Card({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={clsx(
        'rounded-xl border border-slate-800 bg-slate-900/70 backdrop-blur-sm p-5 shadow-sm',
        className
      )}
    >
      {children}
    </div>
  );
}

export function SectionHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-100">{title}</h1>
        <p className="text-sm text-slate-400 mt-0.5">{subtitle}</p>
      </div>
      {action && <div className="flex items-center gap-2">{action}</div>}
    </div>
  );
}

export function MetricCard({
  label,
  value,
  sublabel,
  accent = 'indigo',
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  accent?: 'indigo' | 'emerald' | 'amber' | 'rose' | 'cyan';
}) {
  const accentMap = {
    indigo: 'border-l-indigo-500',
    emerald: 'border-l-emerald-500',
    amber: 'border-l-amber-500',
    rose: 'border-l-rose-500',
    cyan: 'border-l-cyan-500',
  };
  return (
    <div
      className={clsx(
        'rounded-xl border border-slate-800 border-l-2 bg-slate-900/70 p-4',
        accentMap[accent]
      )}
    >
      <div className="text-xs font-medium uppercase tracking-wider text-slate-400">{label}</div>
      <div className="text-2xl font-semibold text-slate-100 mt-1 font-mono">{value}</div>
      {sublabel && <div className="text-xs text-slate-400 mt-1">{sublabel}</div>}
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const s = (status || '').toUpperCase();
  const styles =
    s === 'SUCCEEDED' || s === 'PASSED' || s === 'APPROVED' || s === 'HEALTHY' || s === 'ACTIVE' || s === 'RESOLVED' || s === 'SUCCESS' || s === 'INDEXED'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
      : s === 'RUNNING' || s === 'INVESTIGATING' || s === 'PREPARING' || s === 'CONNECTED'
      ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
      : s === 'AWAITING_APPROVAL' || s === 'PENDING' || s === 'MEDIUM' || s === 'DEGRADED' || s === 'OPEN'
      ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
      : 'bg-rose-500/15 text-rose-300 border-rose-500/30';

  return (
    <span className={clsx('inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-medium font-mono', styles)}>
      {s}
    </span>
  );
}

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger' | 'success';
  size?: 'sm' | 'md';
}) {
  const variants = {
    primary: 'bg-indigo-600 hover:bg-indigo-500 text-white border-indigo-500',
    secondary: 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700',
    danger: 'bg-rose-600/90 hover:bg-rose-500 text-white border-rose-500',
    success: 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500',
  };
  const sizes = {
    sm: 'px-2.5 py-1.5 text-xs',
    md: 'px-4 py-2 text-sm',
  };
  return (
    <button
      className={clsx(
        'inline-flex items-center justify-center gap-1.5 rounded-lg border font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer',
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function LoadingState({ label = 'Loading live data from Control Plane...' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2.5 py-12 text-sm text-slate-400">
      <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorState({ message }: { message: string }) {
  return (
    <div className="rounded-xl border border-rose-500/30 bg-rose-950/30 p-4 flex items-start gap-3 text-sm text-rose-200">
      <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
      <div>
        <div className="font-medium">API Error</div>
        <div className="text-xs text-rose-300/90 mt-0.5">{message}</div>
      </div>
    </div>
  );
}

export function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-800 py-12 px-6 text-center">
      <Inbox className="w-8 h-8 text-slate-600 mx-auto mb-2.5" />
      <div className="text-sm font-medium text-slate-200">{title}</div>
      <div className="text-xs text-slate-400 mt-1 max-w-md mx-auto">{description}</div>
    </div>
  );
}
