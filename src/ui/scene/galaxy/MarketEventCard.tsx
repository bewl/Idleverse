import type { GameState } from '@/types/game.types';
import type { StarSystem } from '@/types/galaxy.types';
import { RESOURCE_REGISTRY } from '@/game/resources/resourceRegistry';
import { getLocalPrice } from '@/game/systems/market/market.logic';
import { marketEventTitle, type MarketEventLink, type MarketEventMark, type MarketEventReliefStatus } from '@/game/selectors/marketEvents';
import { MARKET_EVENT_HEX, marketEventLinkText, marketEventPhaseText } from '@/ui/scene/galaxy/marketEventView';

function ReliefLine({ relief, kind, color }: { relief: MarketEventReliefStatus; kind: MarketEventMark['kind']; color: string }) {
  if (relief.relieved) return <div className="font-ui text-[10px] font-semibold" style={{ color }}>Ended by you. It is fading away.</div>;
  const fraction = relief.needed > 0 ? Math.min(1, relief.units / relief.needed) : 0;
  const verb = kind === 'glut' ? 'Buy' : 'Deliver';
  const remaining = Math.max(0, Math.ceil(relief.needed - relief.units));
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between gap-2 font-ui text-[10px]">
        <span className="text-ink-muted">{verb} about {remaining.toLocaleString()} more to end it</span>
        <span className="shrink-0 font-num text-ink-subtle">{Math.floor(fraction * 100)}%</span>
      </div>
      <div aria-hidden className="h-1 overflow-hidden rounded-full bg-surface-700/80">
        <div className="h-full rounded-full" style={{ width: `${fraction * 100}%`, background: color }} />
      </div>
    </div>
  );
}

/**
 * <summary>The event part of the map's hover card: what the event is, how far it reaches, what it does to prices, where it stands, and the nearest place that can answer it.</summary>
 * <param name="system">The hovered system; prices are read there when it is charted, otherwise at the event's centre when that is charted.</param>
 * <param name="reached">How many systems the event reaches.</param>
 * <param name="linkName">The supplier's or buyer's name, when there is one.</param>
 * <param name="relief">The player's progress towards ending the event.</param>
 */
export function MarketEventBlock({ state, mark, system, charted, reached, link, linkName, relief, extra }: {
  state: GameState;
  mark: MarketEventMark;
  system: StarSystem;
  charted: boolean;
  reached: number;
  link: MarketEventLink | null;
  linkName: string | null;
  relief: MarketEventReliefStatus;
  extra: number;
}) {
  const color = MARKET_EVENT_HEX[mark.kind];
  const nowMs = state.lastUpdatedAt;
  const centreCharted = mark.centerSystemId === state.galaxy.currentSystemId || !!state.galaxy.visitedSystems?.[mark.centerSystemId];
  const priceAt = charted ? system.id : centreCharted ? mark.centerSystemId : null;
  const prices = priceAt
    ? mark.goods.slice(0, 3).map(good => {
      const base = state.systems.market.prices[good] ?? 0;
      return { good, name: RESOURCE_REGISTRY[good]?.name ?? good, ratio: base > 0 ? getLocalPrice(state, good, priceAt) / base : null };
    })
    : [];
  return (
    <div className="flex flex-col gap-1.5 rounded-md px-2 py-1.5" style={{ background: `${color}12`, border: `1px solid ${color}40` }}>
      <div className="flex items-center gap-1.5">
        <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />
        <span className="min-w-0 flex-1 truncate font-ui text-[11px] font-semibold" style={{ color }}>{marketEventTitle(mark)}</span>
        <span className="shrink-0 font-num text-[9px] text-ink-subtle">{Math.round(mark.intensity * 100)}%</span>
      </div>
      <div className="font-ui text-[10px] text-ink-muted">{marketEventPhaseText(mark, nowMs)} · reaches {reached} systems</div>
      {prices.length > 0 ? (
        <div className="flex flex-col gap-0.5">
          {prices.map(price => (
            <div key={price.good} className="flex justify-between gap-2 font-ui text-[10px]">
              <span className="min-w-0 truncate text-ink-muted">{price.name} {priceAt === system.id ? 'here' : 'at the centre'}</span>
              <span className="shrink-0 whitespace-nowrap font-num" style={{ color: price.ratio !== null && price.ratio >= 1 ? '#fbbf24' : '#22d3ee' }}>
                {price.ratio === null ? 'Unknown' : `${Math.round(price.ratio * 100)}% of base`}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="font-ui text-[10px] text-ink-subtle">Prices show once you chart a system inside it.</div>
      )}
      <div className="font-ui text-[10px] text-ink-muted">{marketEventLinkText(link, linkName, mark.kind)}</div>
      <ReliefLine relief={relief} kind={mark.kind} color={color} />
      {extra > 0 && <div className="font-ui text-[9px] text-ink-subtle">and {extra} more {extra === 1 ? 'event' : 'events'} here</div>}
    </div>
  );
}
