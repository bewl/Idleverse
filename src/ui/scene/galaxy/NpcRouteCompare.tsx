import { useGameStore } from '@/stores/gameStore';
import { compareWithNpcs, type NpcCase } from '@/game/selectors/npcTrade';
import type { LaneMarket, TradeOpportunity } from '@/game/selectors/trade';
import { cx } from '@/ui/primitives';
import { compactNumber } from '@/ui/primitives/compare';
import { signedIsk } from '@/ui/scene/galaxy/iskText';

function gapText(gap: number): string {
  return `${gap >= 0 ? '+' : '−'}${Math.abs(gap * 100).toFixed(1)}%`;
}

function toneFor(value: number, baseline: number): string {
  if (Math.abs(value - baseline) < Math.max(1e-6, Math.abs(baseline) * 0.005)) return 'text-ink-strong';
  return value > baseline ? 'text-emerald-300' : 'text-rose-300';
}

/** <summary>A route being set up, measured with no NPC traders, with the ones there now, and after they have answered the player joining; under it, how much the player must carry for them to leave and how long they then stay away. Shows nothing when no NPC trader works these markets.</summary> */
export function NpcRouteCompare({ opportunity, market, amount, keep }: { opportunity: TradeOpportunity; market: LaneMarket; amount: number; keep: boolean }) {
  const state = useGameStore(s => s.state);
  const comparison = compareWithNpcs(state, opportunity, market, amount);
  if (!comparison) return null;
  const { without, now, after, leavePerHour, playerPerHour, returnHours, postEnds } = comparison;
  const cases: NpcCase[] = [without, now, after];
  const leaves = leavePerHour !== null && playerPerHour >= leavePerHour;
  return (
    <div className="flex flex-col gap-1.5 rounded-lg border border-surface-600/60 bg-surface-950/40 px-2.5 py-2">
      <table className="w-full border-collapse font-ui text-ui-xs">
        <thead>
          <tr className="align-bottom text-ui-xs text-ink-subtle">
            <th scope="col" className="pb-1 text-left font-semibold">NPC traders</th>
            <th scope="col" className="pb-1 pl-2 text-right font-semibold">None</th>
            <th scope="col" className="pb-1 pl-2 text-right font-semibold">Now</th>
            <th scope="col" className="pb-1 pl-2 text-right font-semibold">After you join</th>
          </tr>
        </thead>
        <tbody className="font-num">
          <tr className="border-t border-surface-700/60">
            <th scope="row" className="py-1 text-left font-ui font-normal text-ink-muted">Price gap</th>
            {cases.map((item, index) => <td key={index} className={cx('whitespace-nowrap py-1 pl-2 text-right', index === 2 ? toneFor(item.gap, now.gap) : 'text-ink')}>{gapText(item.gap)}</td>)}
          </tr>
          <tr className="border-t border-surface-700/60">
            <th scope="row" className="py-1 text-left font-ui font-normal text-ink-muted">{keep ? 'You save/h' : 'You earn/h'}</th>
            {cases.map((item, index) => <td key={index} className={cx('whitespace-nowrap py-1 pl-2 text-right', index === 2 ? toneFor(item.iskPerHour, now.iskPerHour) : 'text-ink')}>{signedIsk(item.iskPerHour)}</td>)}
          </tr>
          <tr className="border-t border-surface-700/60">
            <th scope="row" className="py-1 text-left font-ui font-normal text-ink-muted">NPC units/h</th>
            {cases.map((item, index) => <td key={index} className="whitespace-nowrap py-1 pl-2 text-right text-ink">{compactNumber(item.npcPerHour)}</td>)}
          </tr>
        </tbody>
      </table>
      <p className="font-ui text-ui-2xs leading-relaxed text-ink-subtle">
        {leavePerHour === null
          ? 'They stay at any amount this market can take.'
          : <>They leave at <span className="font-num text-ink-muted">{compactNumber(leavePerHour)}/h</span>; this route carries <span className={cx('font-num', leaves ? 'text-emerald-300' : 'text-ink-muted')}>{compactNumber(playerPerHour)}/h</span>.</>}
        {leavePerHour !== null && <> {Number.isFinite(returnHours) ? <>Back <span className="font-num text-ink-muted">{Math.round(returnHours)}h</span> after you stop</> : 'They stay out while your posts stand'} ({postEnds} of 2 ends with your post).</>}
      </p>
    </div>
  );
}
