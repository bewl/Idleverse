import { useEffect, useState } from 'react';
import { cx } from '@/ui/primitives/status';

/** <summary>An on/off switch with an accessible name; calls onChange with the new value.</summary> */
export function Switch({ checked, onChange, label, disabled = false }: { checked: boolean; onChange: (next: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        'relative inline-flex h-5 w-[34px] shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-40',
        checked ? 'bg-cyan-400/60' : 'bg-slate-400/25',
      )}
    >
      <span className={cx('absolute h-4 w-4 rounded-full bg-slate-50 transition-[left]', checked ? 'left-4' : 'left-0.5')} />
    </button>
  );
}

/** <summary>A compact whole-number input that commits on blur or Enter, clamped to at least min.</summary> */
export function NumberField({ value, onCommit, label, min = 0, step = 1, className }: { value: number; onCommit: (next: number) => void; label: string; min?: number; step?: number; className?: string }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const commit = () => {
    const parsed = Math.max(min, Math.floor(Number(draft) || 0));
    setDraft(String(parsed));
    if (parsed !== value) onCommit(parsed);
  };
  return (
    <input
      type="number"
      inputMode="numeric"
      aria-label={label}
      min={min}
      step={step}
      value={draft}
      onChange={event => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={event => { if (event.key === 'Enter') commit(); }}
      className={cx('h-8 w-24 rounded-lg border border-surface-600 bg-surface-950 px-2 font-num text-ui-xs text-ink-strong focus:border-cyan-400 focus:outline-none', className)}
    />
  );
}
