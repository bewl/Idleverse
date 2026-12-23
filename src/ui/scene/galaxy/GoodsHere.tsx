import { useMemo, useState, type ReactNode } from 'react';
import { useGameStore } from '@/stores/gameStore';
import type { CourierShipment, PlayerFleet } from '@/types/game.types';
import { saleValueAt, selectFreightDestinations, selectHaulChoices } from '@/game/selectors/freight';
import { goodsAt, hangarSystemId, lotCost, lotUnits, type GoodsLots } from '@/game/systems/market/stationGoods';
import { getSystemById } from '@/game/galaxy/galaxy.gen';
import { formatCredits } from '@/game/resources/resourceRegistry';
import { resourceName } from '@/ui/features/industry/industryFormat';
import { DetailSection, QuietNote } from '@/ui/features/fleets/rosterParts';
import { ActionButton, Dropdown, cx, formatCountdown, GoodArt } from '@/ui/primitives';
import { compactNumber } from '@/ui/primitives/compare';
import { HaulCompare } from '@/ui/scene/galaxy/haulParts';
import { TradePane } from '@/ui/scene/galaxy/TradePane';
import { isk, percent } from '@/ui/scene/galaxy/iskText';

function goodsText(goods: GoodsLots): string {
  const entries = Object.entries(goods);
  const first = entries.slice(0, 2).map(([id, lot]) => `${compactNumber(Math.floor(lot.units))} ${resourceName(id)}`);
  return entries.length > 2 ? `${first.join(', ')} +${entries.length - 2}` : first.join(', ');
}

function MovingRow({ carrier, what, where, eta }: { carrier: string; what: string; where: string; eta: string | null }) {
  return (
    <li className="flex items-baseline gap-2 border-t border-surface-700/60 py-1.5 font-ui text-ui-xs">
      <span className="min-w-0 flex-1 truncate"><span className="text-ink-strong">{carrier}</span> <span className="text-ink-muted">{what}</span></span>
      <span className="shrink-0 text-ink-subtle">{where}</span>
      {eta && <span className="shrink-0 font-num text-ink-strong">{eta}</span>}
    </li>
  );
}

function Moving({ systemId, fleets, shipments, nowMs, nameOf }: { systemId: string; fleets: PlayerFleet[]; shipments: CourierShipment[]; nowMs: number; nameOf: (id: string) => string }) {
  if (fleets.length === 0 && shipments.length === 0) return null;
  return (
    <DetailSection title="On the move">
      <ul className="flex flex-col">
        {fleets.map(fleet => {
          const freight = fleet.freight!;
          const laden = lotUnits(freight.cargo) > 0;
          return (
            <MovingRow
              key={fleet.id}
              carrier={fleet.name}
              what={laden ? goodsText(freight.cargo) : `collecting ${freight.goods.map(resourceName).join(', ')}`}
              where={freight.toSystemId === systemId ? `from ${nameOf(freight.fromSystemId)}` : `to ${nameOf(freight.toSystemId)}`}
              eta={null}
            />
          );
        })}
        {shipments.map(shipment => (
          <MovingRow
            key={shipment.id}
            carrier="Courier"
            what={goodsText(shipment.goods)}
            where={shipment.toSystemId === systemId ? `from ${nameOf(shipment.fromSystemId)}` : `to ${nameOf(shipment.toSystemId)}`}
            eta={formatCountdown((shipment.arrivesAt - nowMs) / 1000)}
          />
        ))}
      </ul>
    </DetailSection>
  );
}

function Waiting({ systemId, held, children }: { systemId: string; held: GoodsLots; children: ReactNode }) {
  const state = useGameStore(s => s.state);
  const sell = useGameStore(s => s.sellStationGoods);
  const courierTo = useGameStore(s => s.hireCourier);
  const sendFleet = useGameStore(s => s.sendFleetForGoods);
  const [skipped, setSkipped] = useState<readonly string[]>([]);
  const [target, setTarget] = useState('');
  const [fleetChoice, setFleetChoice] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const { seed, visitedSystems } = state.galaxy;
  const hqSystemId = hangarSystemId(state);
  const destinations = useMemo(() => selectFreightDestinations({ seed, visitedSystems }, hqSystemId, systemId), [hqSystemId, seed, systemId, visitedSystems]);
  const ids = Object.keys(held);
  const chosen = ids.filter(id => !skipped.includes(id));
  const goods = Object.fromEntries(chosen.map(id => [id, held[id]]));
  const destination = destinations.find(entry => entry.systemId === target) ?? destinations[0] ?? null;
  const choices = destination ? selectHaulChoices(state, systemId, destination.systemId, goods) : { courier: null, fleets: [] };
  const fleet = choices.fleets.find(entry => entry.fleetId === fleetChoice) ?? choices.fleets[0] ?? null;
  const cost = lotCost(goods);
  const credits = state.resources.credits ?? 0;
  const report = (ok: boolean, text: string) => setMessage({ ok, text: ok ? text : 'That did not go through.' });

  const runSell = (id: string) => {
    const units = Math.floor(held[id].units);
    report(sell(systemId, id, units), `Sold ${units.toLocaleString()} ${resourceName(id)} here.`);
  };

  const movable = destination !== null && chosen.length > 0;
  const bar = (movable || message) && (
    <>
      {message && <p role="status" className={cx('font-ui text-ui-xs', message.ok ? 'text-emerald-300' : 'text-amber-200')}>{message.text}</p>}
      {movable && (
        <>
          <p className="truncate font-ui text-ui-xs text-ink-muted">
            <span className="font-num text-ink-strong">{Math.floor(lotUnits(goods)).toLocaleString()}</span> units to <span className="text-ink-strong">{destination.isHq ? `HQ · ${destination.name}` : destination.name}</span>
          </p>
          <div className="flex gap-2">
            <ActionButton
              tone="solid"
              className="flex-1 !px-2"
              disabled={!fleet?.plan}
              onClick={() => fleet && report(sendFleet(fleet.fleetId, systemId, destination.systemId, chosen), `${fleet.name} is on it.`)}
            >
              {fleet?.plan || !fleet ? 'Send fleet · free' : fleet.blocked}
            </ActionButton>
            <ActionButton
              tone="primary"
              className="flex-1 !px-2"
              disabled={!choices.courier || credits < choices.courier.fee}
              onClick={() => report(courierTo(systemId, destination.systemId, chosen), `A courier is taking it to ${destination.name}.`)}
            >
              Courier{!choices.courier ? '' : credits < choices.courier.fee ? ` · short ${isk(choices.courier.fee - credits)} mk` : ` · ${isk(choices.courier.fee)} mk`}
            </ActionButton>
          </div>
        </>
      )}
    </>
  );

  return (
    <TradePane bar={bar}>
      <DetailSection title="Your goods here" trailing={`paid ${formatCredits(Math.round(lotCost(held)))}`}>
        <table className="w-full border-collapse font-ui text-ui-xs">
          <thead>
            <tr className="text-ui-xs text-ink-subtle">
              <th scope="col" className="pb-1 text-left font-semibold">Good</th>
              <th scope="col" className="pb-1 pr-2 text-right font-semibold">Units</th>
              <th scope="col" className="pb-1 pr-2 text-right font-semibold">Paid</th>
              <th scope="col" className="whitespace-nowrap pb-1 text-right font-semibold">Sell here</th>
            </tr>
          </thead>
          <tbody>
            {ids.map(id => {
              const lot = held[id];
              const units = Math.floor(lot.units);
              const value = saleValueAt(state, systemId, { [id]: lot });
              return (
                <tr key={id} className="border-t border-surface-700/60">
                  <th scope="row" className="py-1 pr-2 text-left font-normal text-ink">
                    <label className="flex min-w-0 items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={!skipped.includes(id)}
                        onChange={() => setSkipped(current => (current.includes(id) ? current.filter(entry => entry !== id) : [...current, id]))}
                        className="accent-cyan-400"
                      />
                      <GoodArt resourceId={id} size={28} />
                      <span className="min-w-0 break-words">{resourceName(id)}</span>
                    </label>
                  </th>
                  <td className="py-1 pr-2 text-right font-num text-ink-strong">{compactNumber(units)}</td>
                  <td className="py-1 pr-2 text-right font-num text-ink-subtle">{isk(lot.cost / lot.units)}</td>
                  <td className="py-1 text-right">
                    <button type="button" disabled={value <= 0} onClick={() => runSell(id)} aria-label={`Sell ${units.toLocaleString()} ${resourceName(id)} here`} className="whitespace-nowrap rounded-md border border-surface-600 px-1.5 py-0.5 font-num text-ui-2xs text-cyan-300 hover:border-cyan-400/60 hover:text-cyan-200 disabled:border-transparent disabled:text-ink-subtle">
                      {value > 0 ? `Sell ${isk(value)} (${percent(lot.cost > 0 ? value / lot.cost - 1 : 0)})` : '—'}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {destination && chosen.length > 0 && (
          <div className="mt-1 flex flex-col gap-2 rounded-xl border border-cyan-400/30 bg-surface-900/60 px-3 py-2.5">
            <div className="flex items-center gap-2 font-ui text-ui-xs text-ink-muted">
              <span className="w-14 shrink-0">Bring to</span>
              <Dropdown
                label="Bring the goods to"
                value={destination.systemId}
                options={destinations.map(entry => ({
                  value: entry.systemId,
                  label: entry.isHq ? `HQ · ${entry.name}` : entry.name,
                  trailing: <span className="font-num text-ui-2xs text-ink-subtle">{Math.round(entry.distanceLy)} LY</span>,
                }))}
                onChange={setTarget}
                className="min-w-0 flex-1"
              />
            </div>
            {choices.fleets.length > 0 && fleet && (
              <div className="flex items-center gap-2 font-ui text-ui-xs text-ink-muted">
                <span className="w-14 shrink-0">Fleet</span>
                <Dropdown
                  label="Fleet to send"
                  value={fleet.fleetId}
                  options={choices.fleets.map(entry => ({
                    value: entry.fleetId,
                    label: entry.name,
                    trailing: <span className="font-num text-ui-2xs text-ink-subtle">{entry.plan ? formatCountdown(entry.plan.seconds) : entry.blocked}</span>,
                  }))}
                  onChange={setFleetChoice}
                  className="min-w-0 flex-1"
                />
              </div>
            )}
            <HaulCompare choices={choices} fleet={fleet} goodsCost={cost} saleValue={saleValueAt(state, destination.systemId, goods)} />
          </div>
        )}
      </DetailSection>
      {children}
    </TradePane>
  );
}

/** <summary>The Trade tab's Your goods view: what waits at the station, with the ways to sell or move it, and what is on its way to or from there. The buttons that move goods are always on screen.</summary> */
export function GoodsHere({ systemId }: { systemId: string }) {
  const state = useGameStore(s => s.state);
  const held = goodsAt(state, systemId);
  const touches = (entry: { fromSystemId: string; toSystemId: string }) => entry.fromSystemId === systemId || entry.toSystemId === systemId;
  const fleets = Object.values(state.systems.fleet.fleets).filter(fleet => fleet.freight && fleet.freight.phase !== 'return' && touches(fleet.freight));
  const shipments = (state.systems.market.shipments ?? []).filter(touches);
  const moving = <Moving systemId={systemId} fleets={fleets} shipments={shipments} nowMs={state.lastUpdatedAt} nameOf={id => getSystemById(state.galaxy.seed, id).name} />;
  if (Object.keys(held).length > 0) return <Waiting systemId={systemId} held={held}>{moving}</Waiting>;
  return (
    <TradePane>
      {fleets.length + shipments.length > 0 ? moving : <QuietNote>{systemId === hangarSystemId(state) ? 'Goods at HQ are in your hangar. Nothing is on its way here.' : 'None of your goods are here. Goods you buy here wait at this station.'}</QuietNote>}
    </TradePane>
  );
}
