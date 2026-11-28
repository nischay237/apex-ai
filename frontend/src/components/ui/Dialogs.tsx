import React from 'react';
import * as RadixDialog from '@radix-ui/react-dialog';
import { clsx } from 'clsx';
import { AlertTriangle, Calendar, Search, X } from 'lucide-react';
import { Button } from './Primitives';
import type { DateRangePreset } from '@/utils/formatters';

/* ── RADIX ACCESSIBLE MODAL ────────────────────────────────────────────── */
export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: string;
}) {
  return (
    <RadixDialog.Root open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[2px]" />
        <RadixDialog.Content
          className={clsx(
            'fixed left-1/2 top-1/2 z-50 -translate-x-1/2 -translate-y-1/2 w-[calc(100%-2rem)] rounded-[12px] border border-[var(--border-primary)] bg-[var(--bg-card)] overflow-hidden focus:outline-none',
            maxWidth
          )}
          style={{ boxShadow: 'var(--shadow-popover)' }}
        >
          <div className="px-5 py-4 border-b border-[var(--border-secondary)] flex items-start justify-between gap-4">
            <div>
              <RadixDialog.Title className="text-[15px] font-semibold text-[var(--text-primary)]">
                {title}
              </RadixDialog.Title>
              {description && (
                <RadixDialog.Description className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                  {description}
                </RadixDialog.Description>
              )}
            </div>
            <RadixDialog.Close
              aria-label="Close modal"
              className="p-1 rounded-[6px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </RadixDialog.Close>
          </div>
          <div className="p-5 max-h-[75vh] overflow-y-auto">{children}</div>
          {footer && (
            <div className="px-5 py-3.5 border-t border-[var(--border-secondary)] bg-[var(--bg-secondary)] flex items-center justify-end gap-2">
              {footer}
            </div>
          )}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

/* ── CONFIRMATION DIALOG ───────────────────────────────────────────────── */
export function ConfirmationDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  consequence,
  confirmLabel = 'Confirm',
  tone = 'danger',
  loading = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  consequence?: string;
  confirmLabel?: string;
  tone?: 'danger' | 'success' | 'primary';
  loading?: boolean;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      maxWidth="max-w-md"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button variant={tone} size="sm" onClick={onConfirm} disabled={loading}>
            {loading ? 'Processing...' : confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="flex items-start gap-3">
          <div
            className={clsx(
              'w-8 h-8 rounded-[8px] flex items-center justify-center shrink-0 border',
              tone === 'danger'
                ? 'bg-[var(--semantic-error-soft)] border-[var(--semantic-error-border)] text-[var(--semantic-error)]'
                : tone === 'success'
                ? 'bg-[var(--semantic-success-soft)] border-[var(--semantic-success-border)] text-[var(--semantic-success)]'
                : 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary-border)] text-[var(--accent-primary)]'
            )}
          >
            <AlertTriangle className="w-4 h-4" />
          </div>
          <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">{description}</p>
        </div>
        {consequence && (
          <div className="rounded-[8px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] px-3 py-2.5 text-[12px] text-[var(--text-secondary)]">
            <span className="font-medium text-[var(--text-primary)]">Expected consequence: </span>
            {consequence}
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ── RADIX ACCESSIBLE SLIDE-OVER DRAWER ────────────────────────────────── */
export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  width = 'max-w-xl',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  width?: string;
}) {
  return (
    <RadixDialog.Root open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[1px]" />
        <RadixDialog.Content
          className={clsx(
            'fixed inset-y-0 right-0 z-50 w-full border-l border-[var(--border-primary)] bg-[var(--bg-card)] flex flex-col focus:outline-none',
            width
          )}
          style={{ boxShadow: 'var(--shadow-popover)' }}
        >
          <div className="px-5 py-4 border-b border-[var(--border-secondary)] flex items-start justify-between gap-4 shrink-0">
            <div className="min-w-0">
              <RadixDialog.Title className="text-[15px] font-semibold text-[var(--text-primary)] truncate">
                {title}
              </RadixDialog.Title>
              {subtitle && (
                <RadixDialog.Description className="text-[12px] font-mono text-[var(--text-muted)] truncate mt-0.5">
                  {subtitle}
                </RadixDialog.Description>
              )}
            </div>
            <RadixDialog.Close
              aria-label="Close drawer"
              className="p-1 rounded-[6px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </RadixDialog.Close>
          </div>
          <div className="flex-1 overflow-y-auto p-5 space-y-5">{children}</div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

/* ── FILTER PANEL & DATE RANGE PICKER ──────────────────────────────────── */
export function DateRangePicker({
  value,
  onChange,
}: {
  value: DateRangePreset;
  onChange: (preset: DateRangePreset) => void;
}) {
  const options: Array<{ id: DateRangePreset; label: string }> = [
    { id: '24h', label: '24h' },
    { id: '7d', label: '7d' },
    { id: '30d', label: '30d' },
    { id: 'all', label: 'All' },
  ];
  return (
    <div
      className="inline-flex items-center rounded-[8px] border border-[var(--border-primary)] bg-[var(--bg-secondary)] p-0.5"
      role="group"
      aria-label="Date range filter"
    >
      <span className="px-2 text-[var(--text-muted)]">
        <Calendar className="w-3.5 h-3.5" />
      </span>
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          onClick={() => onChange(opt.id)}
          className={clsx(
            'px-2.5 py-1 rounded-[6px] text-[12px] font-medium transition-colors cursor-pointer',
            value === opt.id
              ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          )}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function FilterPanel({
  search,
  onSearchChange,
  searchPlaceholder = 'Filter records...',
  children,
}: {
  search: string;
  onSearchChange: (val: string) => void;
  searchPlaceholder?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="relative flex-1 min-w-[220px] max-w-sm">
        <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={searchPlaceholder}
          aria-label={searchPlaceholder}
          className="w-full h-9 pl-8 pr-3 rounded-[8px] border border-[var(--border-primary)] bg-[var(--bg-secondary)] text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
        />
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
