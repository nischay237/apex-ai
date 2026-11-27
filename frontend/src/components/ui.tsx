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
        'rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]',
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
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 border-b border-slate-200/80 mb-6">
      <div>
        <h1 className="text-xl font-semibold tracking-[-0.02em] text-[#0F172A]">{title}</h1>
        <p className="text-sm text-slate-500 mt-0.5">{subtitle}</p>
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
    indigo: 'border-t-indigo-600',
    emerald: 'border-t-emerald-600',
    amber: 'border-t-amber-500',
    rose: 'border-t-rose-600',
    cyan: 'border-t-teal-600',
  };
  return (
    <div
      className={clsx(
        'rounded-2xl border border-slate-200/90 border-t-2 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]',
        accentMap[accent]
      )}
    >
      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</div>
      <div className="text-2xl font-semibold text-[#0F172A] mt-1 font-mono">{value}</div>
      {sublabel && <div className="text-xs text-slate-500 mt-1">{sublabel}</div>}
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const s = (status || '').toUpperCase();
  const styles =
    s === 'SUCCEEDED' || s === 'PASSED' || s === 'APPROVED' || s === 'HEALTHY' || s === 'ACTIVE' || s === 'RESOLVED' || s === 'SUCCESS' || s === 'INDEXED'
      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
      : s === 'RUNNING' || s === 'INVESTIGATING' || s === 'PREPARING' || s === 'CONNECTED'
      ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
      : s === 'AWAITING_APPROVAL' || s === 'PENDING' || s === 'MEDIUM' || s === 'DEGRADED' || s === 'OPEN'
      ? 'bg-amber-50 text-amber-900 border-amber-200'
      : 'bg-rose-50 text-rose-800 border-rose-200';

  return (
    <span className={clsx('inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold font-mono', styles)}>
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
    primary: 'bg-[#0F172A] hover:bg-slate-800 text-white border-[#0F172A]',
    secondary: 'bg-white hover:bg-slate-50 text-[#0F172A] border-slate-300',
    danger: 'bg-rose-600 hover:bg-rose-700 text-white border-rose-600',
    success: 'bg-emerald-700 hover:bg-emerald-800 text-white border-emerald-700',
  };
  const sizes = {
    sm: 'px-3 py-1.5 text-xs',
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
    <div className="flex items-center justify-center gap-2.5 py-12 text-sm text-slate-500">
      <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorState({ message }: { message: string }) {
  return (
    <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 flex items-start gap-3 text-sm text-rose-900">
      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
      <div>
        <div className="font-semibold">API Error</div>
        <div className="text-xs text-rose-800 mt-0.5">{message}</div>
      </div>
    </div>
  );
}

export function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-12 px-6 text-center">
      <Inbox className="w-8 h-8 text-slate-400 mx-auto mb-2.5" />
      <div className="text-sm font-semibold text-[#0F172A]">{title}</div>
      <div className="text-xs text-slate-500 mt-1 max-w-md mx-auto">{description}</div>
    </div>
  );
}
