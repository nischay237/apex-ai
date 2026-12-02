import React from 'react';
import { clsx } from 'clsx';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ClipboardCheck,
  Code2,
  Cpu,
  FlaskConical,
  Inbox,
  Info,
  Layers,
  Loader2,
  Rocket,
  Shield,
  Siren,
  X,
  XCircle,
} from 'lucide-react';
import { useUiStore } from '@/stores/uiStore';

/* ── SURFACE CARD ──────────────────────────────────────────────────────── */
export function Card({
  children,
  className,
  padding = 'md',
}: {
  children: React.ReactNode;
  className?: string;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}) {
  const pad = { none: '', sm: 'p-3', md: 'p-4', lg: 'p-5' }[padding];
  return (
    <div
      className={clsx(
        'rounded-[10px] border border-[var(--border-secondary)] bg-[var(--bg-card)]',
        pad,
        className
      )}
    >
      {children}
    </div>
  );
}

/* ── PAGE HEADER ───────────────────────────────────────────────────────── */
export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[var(--border-secondary)]">
      <div className="space-y-1 min-w-0">
        <h1 className="text-[24px] sm:text-[26px] font-semibold tracking-[-0.025em] leading-tight text-[var(--text-primary)]">
          {title}
        </h1>
        <p className="text-[13px] text-[var(--text-secondary)] max-w-2xl">{subtitle}</p>
      </div>
      {action && <div className="flex flex-wrap items-center gap-2 shrink-0">{action}</div>}
    </div>
  );
}

export const SectionHeader = PageHeader;

/* ── METRIC CARD ───────────────────────────────────────────────────────── */
export function MetricCard({
  label,
  value,
  sublabel,
  trend,
  tone = 'neutral',
  onClick,
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  trend?: { label: string; direction: 'up' | 'down' | 'neutral' };
  tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'error' | 'info';
  onClick?: () => void;
}) {
  const dotColor = {
    neutral: 'bg-[var(--text-muted)]',
    accent: 'bg-[var(--accent-primary)]',
    success: 'bg-[var(--semantic-success)]',
    warning: 'bg-[var(--semantic-warning)]',
    error: 'bg-[var(--semantic-error)]',
    info: 'bg-[var(--semantic-info)]',
  }[tone];

  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={clsx(
        'text-left w-full h-full flex flex-col justify-between rounded-[10px] border border-[var(--border-secondary)] bg-[var(--bg-card)] p-4 transition-colors',
        onClick && 'hover:border-[var(--border-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer'
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11.5px] font-medium text-[var(--text-secondary)] truncate">{label}</span>
        <span className={clsx('w-1.5 h-1.5 rounded-full shrink-0', dotColor)} aria-hidden="true" />
      </div>
      <div className="mt-2 flex items-baseline justify-between gap-2">
        <span className="text-[24px] font-semibold tracking-[-0.02em] text-[var(--text-primary)] tabular-nums">
          {value}
        </span>
        {trend && (
          <span
            className={clsx(
              'text-[11px] font-mono tabular-nums',
              trend.direction === 'up'
                ? 'text-[var(--semantic-success)]'
                : trend.direction === 'down'
                ? 'text-[var(--semantic-error)]'
                : 'text-[var(--text-muted)]'
            )}
          >
            {trend.label}
          </span>
        )}
      </div>
      {sublabel && (
        <div className="mt-1 text-[12px] text-[var(--text-muted)] truncate">{sublabel}</div>
      )}
    </Tag>
  );
}

/* ── STATUS BADGE ──────────────────────────────────────────────────────── */
export function StatusBadge({ status, compact = false }: { status: string; compact?: boolean }) {
  const s = (status || 'UNKNOWN').toUpperCase();
  let tone = 'border-[var(--border-primary)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]';
  let dot = 'bg-[var(--text-muted)]';

  if (
    [
      'SUCCEEDED',
      'COMPLETED',
      'PASSED',
      'APPROVED',
      'HEALTHY',
      'ACTIVE',
      'RESOLVED',
      'SUCCESS',
      'INDEXED',
      'UP',
      'CLOSED',
      'CONNECTED',
      'LOW',
    ].includes(s)
  ) {
    tone = 'border-[var(--semantic-success-border)] bg-[var(--semantic-success-soft)] text-[var(--semantic-success)]';
    dot = 'bg-[var(--semantic-success)]';
  } else if (
    ['RUNNING', 'INVESTIGATING', 'PREPARING', 'IN_PROGRESS', 'INFO', 'SYNCING'].includes(s)
  ) {
    tone = 'border-[var(--semantic-info-border)] bg-[var(--semantic-info-soft)] text-[var(--semantic-info)]';
    dot = 'bg-[var(--semantic-info)]';
  } else if (
    [
      'AWAITING_APPROVAL',
      'WAITING_FOR_APPROVAL',
      'PENDING',
      'MEDIUM',
      'DEGRADED',
      'OPEN',
      'NEEDS_REVIEW',
      'SEV2',
      'HIGH',
      'QUEUED',
      'HALF_OPEN',
      'IDLE',
    ].includes(s)
  ) {
    tone = 'border-[var(--semantic-warning-border)] bg-[var(--semantic-warning-soft)] text-[var(--semantic-warning)]';
    dot = 'bg-[var(--semantic-warning)]';
  } else if (
    [
      'FAILED',
      'ERROR',
      'REJECTED',
      'CRITICAL',
      'SEV1',
      'BLOCKED',
      'DENIED',
      'CANCELLED',
      'ROLLED_BACK',
      'OFFLINE',
      'UNAVAILABLE',
      'DISABLED',
    ].includes(s)
  ) {
    tone = 'border-[var(--semantic-error-border)] bg-[var(--semantic-error-soft)] text-[var(--semantic-error)]';
    dot = 'bg-[var(--semantic-error)]';
  } else if (['OWNER', 'ADMIN', 'REVIEWER', 'DEVELOPER', 'ENGINEER', 'STAGING', 'PRODUCTION'].includes(s)) {
    tone = 'border-[var(--accent-primary-border)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]';
    dot = 'bg-[var(--accent-primary)]';
  }

  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 rounded-[6px] border font-mono font-medium whitespace-nowrap',
        compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]',
        tone
      )}
    >
      <span className={clsx('w-1.5 h-1.5 rounded-full shrink-0', dot)} aria-hidden="true" />
      <span>{s.replace(/_/g, ' ')}</span>
    </span>
  );
}

/* ── BUTTON ────────────────────────────────────────────────────────────── */
export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
  size?: 'xs' | 'sm' | 'md';
}) {
  const variants = {
    primary:
      'bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-[var(--accent-on-primary)] font-semibold border-transparent',
    secondary:
      'bg-[var(--bg-elevated)] hover:bg-[var(--border-primary)] text-[var(--text-primary)] border-[var(--border-primary)]',
    ghost:
      'bg-transparent hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border-transparent',
    danger:
      'bg-[var(--semantic-error-soft)] hover:bg-[var(--semantic-error)] text-[var(--semantic-error)] hover:text-[#090B10] border-[var(--semantic-error-border)]',
    success:
      'bg-[var(--semantic-success-soft)] hover:bg-[var(--semantic-success)] text-[var(--semantic-success)] hover:text-[#090B10] border-[var(--semantic-success-border)]',
  };
  const sizes = {
    xs: 'h-7 px-2.5 text-[11px] rounded-[7px]',
    sm: 'h-8 px-3 text-[12px] rounded-[7px]',
    md: 'h-9 px-3.5 text-[13px] rounded-[8px]',
  };
  return (
    <button
      className={clsx(
        'inline-flex items-center justify-center gap-1.5 border font-medium transition-colors whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer',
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

/* ── FORM INPUTS ───────────────────────────────────────────────────────── */
export const inputBaseClass =
  'w-full rounded-[8px] border border-[var(--border-primary)] bg-[var(--bg-secondary)] px-3 py-2 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none transition-colors';

export function Input({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className={clsx(inputBaseClass, 'h-9', className)} {...props} />;
}

export function Select({
  className,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={clsx(inputBaseClass, 'h-9', className)} {...props} />;
}

export function Textarea({
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={clsx(inputBaseClass, className)} {...props} />;
}

/* ── TABS ──────────────────────────────────────────────────────────────── */
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  ariaLabel = 'Section tabs',
}: {
  tabs: Array<{ id: T; label: string; count?: number | null }>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="flex flex-wrap items-center gap-x-1 gap-y-0.5 border-b border-[var(--border-secondary)]"
    >
      {tabs.map((tab) => {
        const active = tab.id === value;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={clsx(
              'relative px-2.5 py-2 text-[12.5px] font-medium whitespace-nowrap transition-colors inline-flex items-center gap-1.5 cursor-pointer',
              active
                ? 'text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            <span>{tab.label}</span>
            {tab.count != null && (
              <span className="px-1.5 py-0.5 rounded-[5px] bg-[var(--bg-elevated)] border border-[var(--border-secondary)] text-[10px] font-mono tabular-nums text-[var(--text-secondary)]">
                {tab.count}
              </span>
            )}
            {active && (
              <span
                className="absolute inset-x-0 bottom-0 h-[2px] bg-[var(--accent-primary)] rounded-t"
                aria-hidden="true"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ── AGENT AVATAR & STATUS ─────────────────────────────────────────────── */
export function AgentAvatar({
  department,
  size = 'md',
}: {
  department: string;
  size?: 'sm' | 'md';
}) {
  const dept = (department || '').toUpperCase();
  const Icon = dept.includes('SECURITY')
    ? Shield
    : dept.includes('QA') || dept.includes('QUALITY')
    ? FlaskConical
    : dept.includes('DEVOPS')
    ? Rocket
    : dept.includes('SRE')
    ? Siren
    : dept.includes('EVAL')
    ? ClipboardCheck
    : dept.includes('ARCH')
    ? Layers
    : dept.includes('ENG') || dept.includes('REVIEW')
    ? Code2
    : dept.includes('ORCH')
    ? Cpu
    : Bot;

  return (
    <div
      className={clsx(
        'rounded-[8px] border border-[var(--border-primary)] bg-[var(--bg-elevated)] text-[var(--accent-primary)] flex items-center justify-center shrink-0',
        size === 'sm' ? 'w-7 h-7' : 'w-8 h-8'
      )}
    >
      <Icon className={size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
    </div>
  );
}

export function AgentStatus({ status }: { status: string }) {
  const s = (status || 'IDLE').toUpperCase();
  const cfg =
    s === 'ACTIVE' || s === 'RUNNING'
      ? { color: 'bg-[var(--semantic-success)]', label: s === 'RUNNING' ? 'Running' : 'Active' }
      : s === 'FAILED' || s === 'ERROR'
      ? { color: 'bg-[var(--semantic-error)]', label: 'Failed' }
      : s === 'DISABLED'
      ? { color: 'bg-[var(--text-muted)]', label: 'Disabled' }
      : { color: 'bg-[var(--semantic-warning)]', label: 'Idle' };

  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)]">
      <span className={clsx('w-2 h-2 rounded-full', cfg.color)} aria-hidden="true" />
      <span>{cfg.label}</span>
    </span>
  );
}

/* ── FEEDBACK STATES ───────────────────────────────────────────────────── */
export function LoadingSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-4" role="status" aria-label="Loading content">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-24 rounded-[10px] border border-[var(--border-secondary)] bg-[var(--bg-card)] animate-pulse"
          />
        ))}
      </div>
      <div className="rounded-[10px] border border-[var(--border-secondary)] bg-[var(--bg-card)] p-4 space-y-3">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="h-10 rounded-[7px] bg-[var(--bg-elevated)] animate-pulse" />
        ))}
      </div>
    </div>
  );
}

export function LoadingState({ label = 'Loading live data from Control Plane...' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2.5 py-14 text-[13px] text-[var(--text-secondary)]" role="status">
      <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-primary)]" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="rounded-[10px] border border-[var(--semantic-error-border)] bg-[var(--semantic-error-soft)] p-4 flex items-start justify-between gap-4"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-4 h-4 text-[var(--semantic-error)] shrink-0 mt-0.5" />
        <div>
          <div className="text-[13px] font-semibold text-[var(--text-primary)]">Request failed</div>
          <div className="text-[12px] text-[var(--text-secondary)] mt-0.5 font-mono">{message}</div>
        </div>
      </div>
      {onRetry && (
        <Button size="xs" variant="secondary" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-[10px] border border-dashed border-[var(--border-primary)] bg-[var(--bg-secondary)] py-12 px-6 text-center">
      <Inbox className="w-7 h-7 text-[var(--text-muted)] mx-auto mb-2.5" />
      <div className="text-[14px] font-medium text-[var(--text-primary)]">{title}</div>
      <div className="text-[12px] text-[var(--text-secondary)] mt-1 max-w-md mx-auto">{description}</div>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

/* ── TOAST VIEWPORT ────────────────────────────────────────────────────── */
export function ToastViewport() {
  const toasts = useUiStore((s) => s.toasts);
  const dismissToast = useUiStore((s) => s.dismissToast);
  if (!toasts.length) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-full max-w-sm pointer-events-none"
    >
      {toasts.map((t) => {
        const Icon =
          t.tone === 'success'
            ? CheckCircle2
            : t.tone === 'error'
            ? XCircle
            : t.tone === 'warning'
            ? AlertTriangle
            : Info;
        const iconTone =
          t.tone === 'success'
            ? 'text-[var(--semantic-success)]'
            : t.tone === 'error'
            ? 'text-[var(--semantic-error)]'
            : t.tone === 'warning'
            ? 'text-[var(--semantic-warning)]'
            : 'text-[var(--semantic-info)]';
        return (
          <div
            key={t.id}
            className="pointer-events-auto rounded-[10px] border border-[var(--border-primary)] bg-[var(--bg-elevated)] p-3.5 flex items-start gap-2.5"
            style={{ boxShadow: 'var(--shadow-popover)' }}
          >
            <Icon className={clsx('w-4 h-4 shrink-0 mt-0.5', iconTone)} />
            <div className="flex-1 min-w-0">
              <div className="text-[13px] font-medium text-[var(--text-primary)]">{t.title}</div>
              {t.description && (
                <div className="text-[12px] text-[var(--text-secondary)] mt-0.5">{t.description}</div>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              aria-label="Dismiss notification"
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
