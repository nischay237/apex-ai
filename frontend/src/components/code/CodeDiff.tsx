import React, { useMemo, useState } from 'react';
import { clsx } from 'clsx';
import { Check, Columns2, Copy, FileCode2, Rows2 } from 'lucide-react';
import { Button } from '@/components/ui/Primitives';

interface DiffLine {
  type: 'add' | 'del' | 'meta' | 'ctx';
  text: string;
  oldNo: number | null;
  newNo: number | null;
}

function parseUnifiedDiff(raw: string): DiffLine[] {
  const lines = (raw || '').split('\n');
  const out: DiffLine[] = [];
  let oldLine = 0;
  let newLine = 0;

  for (const line of lines) {
    const hunk = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunk) {
      oldLine = Number(hunk[1]);
      newLine = Number(hunk[2]);
      out.push({ type: 'meta', text: line, oldNo: null, newNo: null });
    } else if (
      line.startsWith('diff --git') ||
      line.startsWith('index ') ||
      line.startsWith('--- ') ||
      line.startsWith('+++ ')
    ) {
      out.push({ type: 'meta', text: line, oldNo: null, newNo: null });
    } else if (line.startsWith('+')) {
      out.push({ type: 'add', text: line.slice(1), oldNo: null, newNo: newLine++ });
    } else if (line.startsWith('-')) {
      out.push({ type: 'del', text: line.slice(1), oldNo: oldLine++, newNo: null });
    } else {
      out.push({
        type: 'ctx',
        text: line.startsWith(' ') ? line.slice(1) : line,
        oldNo: oldLine ? oldLine++ : null,
        newNo: newLine ? newLine++ : null,
      });
    }
  }
  return out;
}

export function CodeDiff({
  diff,
  fileName,
}: {
  diff: string;
  fileName?: string;
}) {
  const [mode, setMode] = useState<'unified' | 'split'>('unified');
  const [copied, setCopied] = useState(false);

  const parsed = useMemo(() => parseUnifiedDiff(diff), [diff]);
  const additions = parsed.filter((l) => l.type === 'add').length;
  const deletions = parsed.filter((l) => l.type === 'del').length;

  const copyDiff = () => {
    void navigator.clipboard?.writeText(diff);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="rounded-[10px] border border-[var(--border-secondary)] bg-[var(--bg-card)] overflow-hidden">
      <div className="px-3.5 py-2.5 border-b border-[var(--border-secondary)] bg-[var(--bg-secondary)] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <FileCode2 className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
          <span className="font-mono text-[12px] text-[var(--text-primary)] truncate">
            {fileName || 'unified.diff'}
          </span>
          <span className="text-[11px] font-mono text-[var(--semantic-success)] tabular-nums">+{additions}</span>
          <span className="text-[11px] font-mono text-[var(--semantic-error)] tabular-nums">-{deletions}</span>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="inline-flex rounded-[7px] border border-[var(--border-primary)] bg-[var(--bg-card)] p-0.5">
            <button
              type="button"
              onClick={() => setMode('unified')}
              className={clsx(
                'px-2 py-1 rounded-[5px] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer',
                mode === 'unified'
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)]'
              )}
            >
              <Rows2 className="w-3 h-3" />
              Unified
            </button>
            <button
              type="button"
              onClick={() => setMode('split')}
              className={clsx(
                'px-2 py-1 rounded-[5px] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer',
                mode === 'split'
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)]'
              )}
            >
              <Columns2 className="w-3 h-3" />
              Split
            </button>
          </div>
          <Button size="xs" variant="ghost" onClick={copyDiff}>
            {copied ? <Check className="w-3 h-3 text-[var(--semantic-success)]" /> : <Copy className="w-3 h-3" />}
            {copied ? 'Copied' : 'Copy'}
          </Button>
        </div>
      </div>

      <div className="max-h-[520px] overflow-auto font-mono text-[12px] leading-relaxed">
        {mode === 'unified' ? (
          <table className="w-full border-collapse">
            <tbody>
              {parsed.map((line, idx) => (
                <tr
                  key={idx}
                  className={clsx(
                    line.type === 'add' && 'bg-[var(--semantic-success-soft)]',
                    line.type === 'del' && 'bg-[var(--semantic-error-soft)]',
                    line.type === 'meta' && 'bg-[var(--bg-secondary)]'
                  )}
                >
                  <td className="w-10 px-2 py-0.5 text-right select-none text-[11px] text-[var(--text-muted)] tabular-nums border-r border-[var(--border-secondary)]">
                    {line.oldNo ?? ''}
                  </td>
                  <td className="w-10 px-2 py-0.5 text-right select-none text-[11px] text-[var(--text-muted)] tabular-nums border-r border-[var(--border-secondary)]">
                    {line.newNo ?? ''}
                  </td>
                  <td className="w-5 px-1.5 py-0.5 text-center select-none font-semibold">
                    {line.type === 'add' ? (
                      <span className="text-[var(--semantic-success)]">+</span>
                    ) : line.type === 'del' ? (
                      <span className="text-[var(--semantic-error)]">-</span>
                    ) : null}
                  </td>
                  <td
                    className={clsx(
                      'px-2 py-0.5 whitespace-pre',
                      line.type === 'meta'
                        ? 'text-[var(--semantic-info)]'
                        : 'text-[var(--text-primary)]'
                    )}
                  >
                    {line.text}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="w-full border-collapse table-fixed">
            <tbody>
              {parsed.map((line, idx) =>
                line.type === 'meta' ? (
                  <tr key={idx} className="bg-[var(--bg-secondary)]">
                    <td colSpan={4} className="px-3 py-1 text-[var(--semantic-info)] truncate">
                      {line.text}
                    </td>
                  </tr>
                ) : (
                  <tr key={idx} className="border-b border-[var(--border-secondary)]/40">
                    <td className="w-10 px-2 py-0.5 text-right text-[11px] text-[var(--text-muted)] tabular-nums select-none border-r border-[var(--border-secondary)]">
                      {line.type !== 'add' ? line.oldNo ?? '' : ''}
                    </td>
                    <td
                      className={clsx(
                        'w-1/2 px-2 py-0.5 whitespace-pre overflow-x-auto border-r border-[var(--border-secondary)]',
                        line.type === 'del' && 'bg-[var(--semantic-error-soft)] text-[var(--text-primary)]'
                      )}
                    >
                      {line.type !== 'add' ? line.text : ''}
                    </td>
                    <td className="w-10 px-2 py-0.5 text-right text-[11px] text-[var(--text-muted)] tabular-nums select-none border-r border-[var(--border-secondary)]">
                      {line.type !== 'del' ? line.newNo ?? '' : ''}
                    </td>
                    <td
                      className={clsx(
                        'w-1/2 px-2 py-0.5 whitespace-pre overflow-x-auto',
                        line.type === 'add' && 'bg-[var(--semantic-success-soft)] text-[var(--text-primary)]'
                      )}
                    >
                      {line.type !== 'del' ? line.text : ''}
                    </td>
                  </tr>
                )
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
