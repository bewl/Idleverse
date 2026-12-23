import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { HqEnv } from '@/ui/features/hq/model/env';
import { findInHq } from '@/ui/features/hq/model/search';
import { useHqGo } from '@/ui/features/hq/hqGo';
import { cx } from '@/ui/primitives';

/** <summary>Finds anything HQ has a page for by its name.</summary> */
export function HqSearch({ env }: { env: HqEnv }) {
  const open = useHqGo();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const [at, setAt] = useState(0);
  const found = useMemo(() => (focused ? findInHq(env, text) : []), [env, focused, text]);
  const shown = focused && text.trim() !== '';
  const choose = (index: number) => {
    const entry = found[index];
    if (!entry) return;
    setText('');
    setAt(0);
    input.current?.blur();
    open(entry.go);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setAt(Math.max(0, Math.min(found.length - 1, at + (event.key === 'ArrowDown' ? 1 : -1)))); }
    if (event.key === 'Enter') choose(at);
    if (event.key === 'Escape') { event.stopPropagation(); setText(''); input.current?.blur(); }
  };
  return (
    <div className="relative w-full max-w-[420px]">
      <input
        ref={input} type="search" role="combobox" aria-label="Find in HQ" aria-expanded={shown} aria-controls="hq-found" aria-autocomplete="list" autoComplete="off" value={text} placeholder="Find a ship, pilot, item, system or contract"
        className="h-9 w-full rounded-[10px] border border-slate-600/70 bg-surface-800 px-3.5 font-ui text-ui-sm text-ink-strong placeholder:text-ink-subtle focus:border-cyan-400 focus:outline-none"
        onChange={event => { setText(event.target.value); setAt(0); }} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onKeyDown={onKeyDown}
      />
      {shown && (
        <ul id="hq-found" role="listbox" className="absolute inset-x-0 top-full z-20 mt-1.5 max-h-[420px] overflow-y-auto rounded-xl border border-slate-600/70 bg-surface-900 p-1.5 shadow-xl">
          {found.length === 0 && <li className="px-2.5 py-2 font-ui text-ui-sm text-ink-subtle">Nothing found for {text.trim()}</li>}
          {found.map((entry, index) => (
            <li key={entry.go.join('/')} role="option" aria-selected={index === at} className={cx('flex cursor-pointer items-baseline justify-between gap-3 rounded-lg px-2.5 py-2 font-ui', index === at && 'bg-surface-600')} onPointerEnter={() => setAt(index)} onPointerDown={event => { event.preventDefault(); choose(index); }}>
              <span className="min-w-0 text-ui-sm text-ink-strong">{entry.label}</span><span className="shrink-0 text-ui-xs text-ink-subtle">{entry.kind}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
