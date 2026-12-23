import { useMemo, useState, type FormEvent, type KeyboardEvent } from 'react';
import wordmark from '@/assets/logo/idleverse-wordmark.svg';
import { FOCUS_DEFINITIONS, FOCUS_IDS, type FocusId } from '@/game/focus/focus.config';
import { CORP_MOTTO_MAX, CORP_NAME_MAX } from '@/game/focus/founding';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { StarField } from '@/ui/effects/StarField';
import { FocusIcon } from '@/ui/features/founding/FocusIcon';
import { FOCUS_FACT_LABELS, foundingFacts } from '@/ui/features/founding/focusFacts';
import { ActionButton, cx } from '@/ui/primitives';

const FIELD_CLASS = 'min-h-[42px] w-full rounded-lg border border-surface-600 bg-surface-950/70 px-3 font-ui text-ui-base text-ink-strong placeholder:text-ink-subtle focus:border-cyan-400 focus:outline-none';
const NUMBER_LABELS: ReadonlySet<string> = new Set(['Ships', 'Marks', 'Goods at HQ']);
const ROWS = FOCUS_FACT_LABELS.length + 1;

function FocusColumn({ focus, seed, selected, tabbable, onSelect, onStep }: {
  focus: FocusId;
  seed: number;
  selected: boolean;
  tabbable: boolean;
  onSelect: () => void;
  onStep: (step: number) => void;
}) {
  const facts = useMemo(() => foundingFacts(focus, seed), [focus, seed]);
  const handleKey = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    onStep(step);
  };
  return (
    <button
      type="button"
      role="radio"
      id={`focus-${focus}`}
      aria-checked={selected}
      tabIndex={tabbable ? 0 : -1}
      onClick={onSelect}
      onKeyDown={handleKey}
      style={{ gridRow: `span ${ROWS}`, gridTemplateRows: 'subgrid' }}
      className={cx(
        'grid rounded-2xl border text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400',
        selected ? 'border-cyan-300 bg-cyan-400/10' : 'border-surface-600/70 bg-surface-900/90 hover:border-slate-400/70',
      )}
    >
      <span className="flex flex-col">
      <span className="fleet-stage flex h-[132px] items-center justify-center rounded-t-2xl">
        <FocusIcon focus={focus} width={210} height={116} />
      </span>
      <span className="flex items-center gap-3 px-4 py-3">
        <span className="flex-1 font-ui text-ui-lg font-semibold text-ink-strong">{FOCUS_DEFINITIONS[focus].name}</span>
        <span aria-hidden="true" className={cx('flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2', selected ? 'border-cyan-300' : 'border-slate-500')}>
          {selected && <span className="h-2.5 w-2.5 rounded-full bg-cyan-300" />}
        </span>
      </span>
      </span>
      {facts.map(fact => (
        <span key={fact.label} className="flex flex-col gap-0.5 border-t border-surface-600/40 px-4 py-2">
          <span className="font-ui text-ui-2xs text-ink-subtle xl:sr-only">{fact.label}</span>
          <span className={cx('text-ui-sm', NUMBER_LABELS.has(fact.label) ? 'font-num' : 'font-ui', fact.value === 'None' ? 'text-ink-subtle' : 'text-ink')}>{fact.value}</span>
        </span>
      ))}
    </button>
  );
}

/** <summary>The first screen of a new save: the player names their corporation, picks its main focus from a side-by-side comparison and founds it.</summary> */
export function FoundingScreen() {
  const seed = useGameStore(s => s.state.galaxy.seed);
  const foundCorporation = useGameStore(s => s.foundCorporation);
  const navigate = useUiStore(s => s.navigate);
  const [name, setName] = useState('');
  const [motto, setMotto] = useState('');
  const [focus, setFocus] = useState<FocusId | null>(null);
  const trimmed = name.trim();
  const ready = trimmed.length > 0 && focus !== null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!trimmed || !focus) return;
    navigate('starmap');
    foundCorporation({ name: trimmed, motto, focus });
  };

  const step = (from: FocusId, by: number) => {
    const next = FOCUS_IDS[(FOCUS_IDS.indexOf(from) + by + FOCUS_IDS.length) % FOCUS_IDS.length];
    setFocus(next);
    document.getElementById(`focus-${next}`)?.focus();
  };

  return (
    <form onSubmit={submit} className="fixed inset-0 flex flex-col bg-surface-950 text-ink">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0"><StarField /></div>
      <div className="relative min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-5 px-6 py-6">
          <img src={wordmark} alt="Idleverse" draggable={false} className="h-auto w-full max-w-[520px] select-none self-center" />
          <h1 className="font-ui text-[26px] font-semibold leading-tight text-ink-strong">Found your corporation</h1>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className="font-ui text-ui-sm font-semibold text-ink">Name</span>
              <input autoFocus value={name} maxLength={CORP_NAME_MAX} onChange={event => setName(event.target.value)} placeholder="Corporation name" autoComplete="off" className={FIELD_CLASS} />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="font-ui text-ui-sm font-semibold text-ink">Motto <span className="font-normal text-ink-subtle">(optional)</span></span>
              <input value={motto} maxLength={CORP_MOTTO_MAX} onChange={event => setMotto(event.target.value)} placeholder="A line for your headquarters" autoComplete="off" className={FIELD_CLASS} />
            </label>
          </div>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 id="focus-heading" className="font-ui text-ui-lg font-semibold text-ink-strong">Main focus</h2>
            <p className="font-ui text-ui-sm text-ink-muted">Sets your start, your Next moves and which licences cost less. Everything else stays open, and you can change it later in Paths.</p>
          </div>
          <div role="radiogroup" aria-labelledby="focus-heading" className="grid grid-cols-1 gap-x-3 gap-y-0 md:grid-cols-2 xl:grid-cols-[128px_repeat(4,minmax(0,1fr))]">
            <div aria-hidden="true" className="hidden xl:grid" style={{ gridRow: `span ${ROWS}`, gridTemplateRows: 'subgrid' }}>
              <span />
              {FOCUS_FACT_LABELS.map(label => <span key={label} className="border-t border-transparent py-2 font-ui text-ui-sm text-ink-subtle">{label}</span>)}
            </div>
            {FOCUS_IDS.map((id, index) => (
              <FocusColumn key={id} focus={id} seed={seed} selected={focus === id} tabbable={focus ? focus === id : index === 0} onSelect={() => setFocus(id)} onStep={by => step(id, by)} />
            ))}
          </div>
        </div>
      </div>
      <div className="relative border-t border-surface-600/60 bg-surface-900/95 py-3.5">
        <div className="mx-auto flex w-full max-w-[1360px] justify-end px-6">
          <ActionButton type="submit" tone="solid" disabled={!ready} className="min-h-[44px] min-w-[280px] px-6 text-ui-base">
            {ready && focus ? `Start as ${FOCUS_DEFINITIONS[focus].name}` : !trimmed && !focus ? 'Enter a name and pick a focus' : !trimmed ? 'Enter a name' : 'Pick a focus'}
          </ActionButton>
        </div>
      </div>
    </form>
  );
}
