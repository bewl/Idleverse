import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { getSystemById } from '@/game/galaxy/galaxy.gen';
import { formatCredits } from '@/game/resources/resourceRegistry';
import { lotCost, type GoodsLots } from '@/game/systems/market/stationGoods';
import { resourceName } from '@/ui/features/industry/industryFormat';
import { DetailSection } from '@/ui/features/fleets/rosterParts';
import { ActionButton, GoodArt, formatCountdown } from '@/ui/primitives';

function lotsText(goods: GoodsLots): string {
  return Object.entries(goods).map(([id, lot]) => `${Math.floor(lot.units).toLocaleString()} ${resourceName(id)}`).join(', ');
}

/** <summary>The corporation's goods away from HQ, by station, with couriers under way. Each row opens the map on that system's Trade tab, where the goods can be sold or moved. Shows nothing when there are none.</summary> */
export function StationGoodsList() {
  const seed = useGameStore(s => s.state.galaxy.seed);
  const stationGoods = useGameStore(s => s.state.systems.market.stationGoods);
  const shipments = useGameStore(s => s.state.systems.market.shipments);
  const nowMs = useGameStore(s => s.state.lastUpdatedAt);
  const openSystemGoods = useUiStore(s => s.openSystemGoods);
  const waiting = Object.entries(stationGoods ?? {});
  if (waiting.length === 0 && (shipments ?? []).length === 0) return null;
  const nameOf = (id: string) => getSystemById(seed, id).name;
  return (
    <DetailSection title="Your goods at stations">
      <ul className="flex flex-col gap-[7px]">
        {waiting.map(([systemId, goods]) => (
          <li key={systemId} className="flex min-h-[62px] items-center gap-3 rounded-xl bg-slate-400/[0.055] py-1.5 pl-2.5 pr-3 font-ui">
            <GoodArt resourceId={Object.keys(goods)[0] ?? ''} size={46} />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate text-ui-sm font-medium text-ink-strong">{nameOf(systemId)}</span>
              <span className="truncate text-ui-2xs text-ink-subtle">{lotsText(goods)} · paid {formatCredits(Math.round(lotCost(goods)))}</span>
            </span>
            <ActionButton tone="tint" onClick={() => openSystemGoods(systemId)}>Open on map</ActionButton>
          </li>
        ))}
        {(shipments ?? []).map(shipment => (
          <li key={shipment.id} className="flex min-h-[62px] items-center gap-3 rounded-xl bg-slate-400/[0.055] py-1.5 pl-2.5 pr-3 font-ui">
            <GoodArt resourceId={Object.keys(shipment.goods)[0] ?? ''} size={46} />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate text-ui-sm font-medium text-ink-strong">Courier to {nameOf(shipment.toSystemId)}</span>
              <span className="truncate text-ui-2xs text-ink-subtle">{lotsText(shipment.goods)} · from {nameOf(shipment.fromSystemId)}</span>
            </span>
            <span className="font-num text-ui-xs text-ink-strong">{formatCountdown((shipment.arrivesAt - nowMs) / 1000)}</span>
          </li>
        ))}
      </ul>
    </DetailSection>
  );
}
