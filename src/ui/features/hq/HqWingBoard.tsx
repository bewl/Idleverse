import { useState } from 'react';
import { HqCard, HqEmpty, HqTextLink } from '@/ui/features/hq/HqCard';
import { ArtPicture } from '@/ui/primitives';
import { HQ_COLOR, type HqWingCard } from '@/ui/features/hq/model/types';

const conditionColor = (percent: number) => (percent < 40 ? HQ_COLOR.bad : percent < 60 ? HQ_COLOR.warn : HQ_COLOR.good);

function SmallBar({ text, percent, color }: { text: string; percent: number; color: string }) {
  return (
    <span className="flex min-w-0 flex-col gap-1.5">
      <span className="truncate font-ui text-ui-xs text-ink">{text}</span>
      <span className="h-1 overflow-hidden rounded-full bg-surface-600"><span className="block h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, percent))}%`, background: color }} /></span>
    </span>
  );
}

const FIRST = 12;

/** <summary>Every wing with its ships side by side: what it does, how full its holds are and what shape its hulls are in.</summary> */
export function HqWingBoard({ items, empty }: { items: readonly HqWingCard[]; empty: string }) {
  const [all, setAll] = useState(false);
  if (items.length === 0) return <HqCard><HqEmpty>{empty}</HqEmpty></HqCard>;
  return (
    <div className="flex flex-col gap-3">
      <div className="hq-half grid items-start gap-4">
        {(all ? items : items.slice(0, FIRST)).map(wing => (
          <HqCard key={wing.id} title={wing.name} go={wing.go} aside={<span className="font-ui text-ui-xs text-ink-subtle">{wing.kind}</span>}>
            <span className="flex items-center gap-2 font-ui text-ui-sm text-ink"><span className="h-2 w-2 shrink-0 rounded-full" style={{ background: wing.color }} aria-hidden="true" />{wing.text}</span>
            {wing.hold && <SmallBar text={wing.hold.text} percent={wing.hold.percent} color={HQ_COLOR.active} />}
            {wing.ships.length === 0 && <HqEmpty>No ships in this wing.</HqEmpty>}
            <ul className="flex flex-col gap-2">
              {wing.ships.map(ship => (
                <li key={ship.id} className="grid grid-cols-[56px_minmax(0,1fr)_104px] items-center gap-3">
                  <ArtPicture art={{ hull: ship.shipClass }} width={56} height={42} />
                  <span className="flex min-w-0 flex-col items-start">
                    <HqTextLink go={ship.go} className="text-ui-sm font-medium">{ship.name}</HqTextLink>
                    <span className="max-w-full truncate font-ui text-ui-xs text-ink-subtle">{ship.hull}, {ship.pilot ?? 'no pilot'}</span>
                  </span>
                  <SmallBar text={`Condition ${Math.round(ship.condition)}%`} percent={ship.condition} color={conditionColor(ship.condition)} />
                </li>
              ))}
            </ul>
          </HqCard>
        ))}
      </div>
      {items.length > FIRST && <button type="button" className="self-start font-ui text-ui-sm text-cyan-200 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400" onClick={() => setAll(!all)}>{all ? `Show the first ${FIRST}` : `Show all ${items.length}`}</button>}
    </div>
  );
}
