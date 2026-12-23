import { useEffect, useRef, useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { formatCredits } from '@/game/resources/resourceRegistry';
import { licenceRows, type LicenceRow } from '@/game/selectors/licences';
import { pointsToSpend } from '@/game/tree/build';
import { DetailSection, LevelBoxes } from '@/ui/features/fleets/rosterParts';
import { LicenceArt } from '@/ui/features/licences/LicenceArt';
import { BuyLicenceButton } from '@/ui/features/licences/LicenceGate';
import { ActionButton, DockedHeader, cx } from '@/ui/primitives';

function LicenceLine({ row, wanted }: { row: LicenceRow; wanted: boolean }) {
  const ref = useRef<HTMLLIElement | null>(null);
  const done = row.price === null;
  const several = row.steps.length > 1;

  useEffect(() => {
    if (wanted) ref.current?.scrollIntoView({ block: 'center' });
  }, [wanted]);

  return (
    <li ref={ref} className={cx('flex items-start gap-3 rounded-xl border py-2.5 pl-2.5 pr-3 font-ui', wanted ? 'border-cyan-300/70 bg-cyan-400/[0.07]' : 'border-transparent bg-slate-400/[0.055]')}>
      <LicenceArt id={row.id} className={done ? 'opacity-60' : undefined} />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className={cx('text-ui-base font-semibold', done ? 'text-ink' : 'text-ink-strong')}>{row.name}</span>
            {several && <LevelBoxes level={row.held} of={row.steps.length} label={row.name} />}
            {row.suggested && <span className="text-ui-xs font-semibold text-cyan-300">Next on your plan</span>}
          </span>
          {row.change && (
            <span className="text-ui-xs text-ink-muted">{row.change.label} <span className="font-num text-ink">{row.change.now}</span> → <span className="font-num text-emerald-300">{row.change.after}</span></span>
          )}
        </div>
        {done ? <span className="shrink-0 text-ui-xs text-emerald-300">Held</span> : (
          <div className="flex shrink-0 flex-col items-end gap-1">
            <BuyLicenceButton id={row.id} />
            <span className="font-num text-ui-2xs text-ink-subtle">
              {row.fullPrice !== null && <s>{formatCredits(row.fullPrice)}</s>} {(row.fullPrice !== null || !row.affordable) && formatCredits(row.price ?? 0)}
            </span>
          </div>
        )}
      </div>
      <ol className="flex flex-col gap-1 text-ui-xs">
        {row.steps.map((step, index) => (
          <li key={index} className="flex items-baseline gap-2">
            <span aria-hidden="true" className={cx('h-1.5 w-1.5 shrink-0 -translate-y-px rounded-full', step.held ? 'bg-emerald-400' : index === row.held ? 'bg-cyan-300' : 'bg-surface-600')} />
            <span className={step.held ? 'text-ink-muted' : index === row.held ? 'text-ink' : 'text-ink-subtle'}>{step.opens}{step.held && <span className="sr-only"> (held)</span>}</span>
          </li>
        ))}
      </ol>
      </div>
    </li>
  );
}

/** <summary>The Licences panel: every licence a corporation can buy with marks, what each step opens, its price and the button that buys it.</summary> */
export function LicencesPanel() {
  const state = useGameStore(s => s.state);
  const navigate = useUiStore(s => s.navigate);
  const focusTarget = useUiStore(s => s.focusTarget);
  const clearFocus = useUiStore(s => s.clearFocus);
  const [wanted, setWanted] = useState<string | null>(null);
  const groups = licenceRows(state);
  const rows = groups.flatMap(group => group.rows);
  const held = rows.reduce((sum, row) => sum + row.held, 0);
  const total = rows.reduce((sum, row) => sum + row.steps.length, 0);
  const points = pointsToSpend(state);

  useEffect(() => {
    if (focusTarget?.entityType !== 'licence') return;
    setWanted(focusTarget.entityId);
    clearFocus();
  }, [focusTarget, clearFocus]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DockedHeader
        title="Licences"
        summary={`${held} of ${total} held · ${formatCredits(Math.floor(state.resources.credits ?? 0))}`}
        actions={<ActionButton size="sm" tone={points > 0 ? 'solid' : 'primary'} onClick={() => navigate('tree')}>{points > 0 ? `Skill trees, ${points} to spend` : 'Skill trees'}</ActionButton>}
      />
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 pt-1">
        <div className="flex flex-col gap-5">
          {groups.map(({ group, label, rows: lines }) => (
            <DetailSection key={group} title={label} trailing={`${lines.reduce((sum, row) => sum + row.held, 0)} of ${lines.reduce((sum, row) => sum + row.steps.length, 0)}`}>
              <ul className="flex flex-col gap-[7px]">
                {lines.map(row => <LicenceLine key={row.id} row={row} wanted={wanted === row.id} />)}
              </ul>
            </DetailSection>
          ))}
        </div>
      </div>
    </div>
  );
}
