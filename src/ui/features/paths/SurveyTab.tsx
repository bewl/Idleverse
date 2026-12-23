import { useState } from 'react';
import { formatCredits } from '@/game/resources/resourceRegistry';
import { chainLootScale, chainPay, openChains } from '@/game/paths/chains';
import { KEPT_NPC_TRADE, keptSignals, SOLD_NPC_TRADE, starCharts, type StarChart } from '@/game/paths/charts';
import { NULL_DEPTH, canCallBack, expeditionBlocker, maxDepth, maxSupplies, skippedWormholes, supplyPrice, turnBackAt, expeditionDoors, forecastExpedition, hoursToDoor, nextLegAt, openExpeditions } from '@/game/paths/expeditions';
import { jobBlocker } from '@/game/paths/fleetJobs';
import { claimTerms, claimablePockets, claimsOf, pairOpen } from '@/game/paths/pairs';
import { regionName, systemOf } from '@/game/paths/places';
import { rankOpens } from '@/game/paths/ranks';
import { ORE_BELTS } from '@/game/systems/mining/mining.config';
import { getBeltRichnessForSystem } from '@/game/systems/mining/mining.logic';
import { useGameStore } from '@/stores/gameStore';
import { DetailSection, QuietNote } from '@/ui/features/fleets/rosterParts';
import { FactRow, FleetSend, LockedPart, PathItem } from '@/ui/features/paths/pathParts';
import { placeText, systemName, timeLeft } from '@/ui/features/paths/pathFormat';
import { usePaths } from '@/ui/features/paths/pathsContext';
import { ActionButton, CompareTable, Dropdown, GoodArt, Meter, Segmented, formatCountdown } from '@/ui/primitives';

const CHARTS_SHOWN = 8;

function whereText(name: string): string {
  return `In ${name}`;
}

function Chains() {
  const { state, run } = usePaths();
  const explore = useGameStore(s => s.exploreSystem);
  const drop = useGameStore(s => s.dropChain);
  const chains = openChains(state);
  return (
    <DetailSection title="Site chains">
      {chains.length === 0 && <QuietNote>No chain open. A worked site can point to one.</QuietNote>}
      {chains.map(chain => {
        const security = systemOf(state.galaxy.seed, chain.systemId)?.security ?? 'highsec';
        const scanner = Object.values(state.systems.fleet.fleets).find(fleet => fleet.isScanning && (fleet.fleetOrder?.destinationSystemId ?? fleet.currentSystemId) === chain.systemId);
        return (
          <PathItem
            key={chain.id}
            tone={scanner ? 'active' : 'plain'}
            title={chain.name}
            detail={placeText(state, chain.systemId)}
            action={scanner ? <span className="font-ui text-ui-xs text-cyan-200">{scanner.name} is on it</span> : <FleetSend label="Follow" blocker={fleetId => jobBlocker(state, fleetId)} detail={fleetId => whereText(systemName(state, state.systems.fleet.fleets[fleetId].currentSystemId))} onSend={fleetId => run(() => explore(fleetId, chain.systemId), 'Following the trail.')} />}
          >
            <Meter value={(chain.step - 1) / chain.steps} size="md" showValue label="Sites worked" valueText={`Site ${chain.step} of ${chain.steps}`} />
            <div className="flex flex-wrap items-end justify-between gap-3">
              <FactRow facts={[
                { label: 'Loot here', value: `×${chainLootScale(state, chain.step, chain.steps).toFixed(2)}` },
                { label: 'Pay at the end, here', value: formatCredits(chainPay(state, security)) },
              ]} />
              <ActionButton size="sm" tone="ghost" onClick={() => run(() => drop(chain.id), 'Trail dropped.')}>Drop trail</ActionButton>
            </div>
          </PathItem>
        );
      })}
    </DetailSection>
  );
}

function ChartCard({ chart }: { chart: StarChart }) {
  const { state, run } = usePaths();
  const send = useGameStore(s => s.chartConstellation);
  const settle = useGameStore(s => s.settleChart);
  const full = chart.charted >= chart.systems.length;
  const surveyor = Object.values(state.systems.fleet.fleets).find(fleet => fleet.chartingKey === chart.key);
  return (
    <PathItem
      tone={full ? 'warn' : surveyor ? 'active' : 'plain'}
      title={chart.name}
      detail={regionName(state.galaxy.seed, chart.regionIndex)}
      action={full
        ? <span className="flex gap-2"><ActionButton size="sm" tone="secondary" onClick={() => run(() => settle(chart.key, 'kept'), 'Chart kept.')}>Keep it</ActionButton><ActionButton size="sm" tone="solid" onClick={() => run(() => settle(chart.key, 'sold'), 'Chart sold.')}>Sell for {formatCredits(chart.price)}</ActionButton></span>
        : surveyor ? <span className="font-ui text-ui-xs text-cyan-200">{surveyor.name} is charting</span>
          : <FleetSend label="Chart" blocker={fleetId => jobBlocker(state, fleetId)} detail={fleetId => whereText(systemName(state, state.systems.fleet.fleets[fleetId].currentSystemId))} onSend={fleetId => run(() => send(fleetId, chart.key), 'Charting.')} />}
    >
      {full ? (
        <CompareTable nowLabel="Sell" nextLabel="Keep" rows={[
          { label: 'Marks now', format: 'isk', now: chart.price, next: 0, better: 'higher' },
          { label: 'Signals a system', format: 'text', now: 'No change', next: `+${keptSignals(state)}`, better: null },
          { label: 'NPC trade', format: 'multiplier', now: SOLD_NPC_TRADE, next: KEPT_NPC_TRADE, better: null },
        ]} />
      ) : (
        <>
          <Meter value={chart.charted / chart.systems.length} size="md" showValue label="Systems charted" valueText={`${chart.charted} of ${chart.systems.length} systems`} />
          <FactRow facts={[{ label: 'Sells for', value: formatCredits(chart.price), tone: 'text-emerald-300' }]} />
        </>
      )}
    </PathItem>
  );
}

function Charts() {
  const { state } = usePaths();
  const charts = starCharts(state);
  const open = charts.filter(chart => chart.fate === null);
  const settled = charts.filter(chart => chart.fate !== null);
  return (
    <DetailSection title="Star charts" trailing={`${settled.length} completed`}>
      {open.length === 0 && <QuietNote>No constellation started.</QuietNote>}
      {open.slice(0, CHARTS_SHOWN).map(chart => <ChartCard key={chart.key} chart={chart} />)}
      {open.length > CHARTS_SHOWN && <QuietNote>{open.length - CHARTS_SHOWN} more with fewer systems charted.</QuietNote>}
      {settled.length > 0 && <p className="font-ui text-ui-xs text-ink-muted">{settled.map(chart => `${chart.name} (${chart.fate})`).join(', ')}</p>}
    </DetailSection>
  );
}

function ExpeditionPlanner() {
  const { state, run } = usePaths();
  const start = useGameStore(s => s.startExpedition);
  const least = skippedWormholes(state) + 1;
  const [picked, setDepth] = useState(String(least));
  const depth = String(Math.max(least, Math.min(maxDepth(state), Number(picked))));
  const limit = turnBackAt(state);
  const [taken, setSupplies] = useState('0');
  const supplies = String(Math.min(maxSupplies(state), Number(taken)));
  const [fleetId, setFleetId] = useState<string | null>(null);
  const [doorId, setDoorId] = useState<string | null>(null);
  const doors = expeditionDoors(state);
  const shown = fleetId ?? Object.keys(state.systems.fleet.fleets).find(id => !expeditionBlocker(state, id)) ?? Object.keys(state.systems.fleet.fleets)[0];
  const fleet = shown ? state.systems.fleet.fleets[shown] : undefined;
  if (doors.length === 0) return <QuietNote>No wormhole found yet. Scanning turns them up.</QuietNote>;
  if (!fleet) return <QuietNote>No fleets.</QuietNote>;
  const routes = doors.map(id => ({ id, hours: hoursToDoor(state, fleet.id, id) })).filter((door): door is { id: string; hours: number } => door.hours !== null).sort((a, b) => a.hours - b.hours);
  const door = routes.find(entry => entry.id === doorId) ?? routes[0];
  const forecast = forecastExpedition(state, fleet, Number(depth), Number(supplies));
  const one = forecastExpedition(state, fleet, least, 0);
  const flight = door ? door.hours * 2 : 0;
  const poor = forecast.cost > (state.resources.credits ?? 0);
  return (
    <PathItem
      title="Plan an expedition"
      detail={`The fleet is out of reach until it returns. ${limit === null ? 'It never turns back by itself.' : `It turns back at ${limit}% hull damage.`}`}
      action={<FleetSend label="Send" blocker={id => expeditionBlocker(state, id) ?? (door ? poor ? 'Not enough marks for supplies' : null : 'No way to a wormhole')} detail={id => `Reaches ${forecastExpedition(state, state.systems.fleet.fleets[id], Number(depth), Number(supplies)).reaches} of ${depth}`} onPick={setFleetId} onSend={id => door && run(() => start(id, door.id, Number(depth), Number(supplies)), 'The expedition is off.')} />}
    >
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 font-ui text-ui-xs text-ink-muted">
        <span className="flex items-center gap-2">Wormholes<Segmented label="Wormholes to go through" value={depth} onChange={setDepth} options={Array.from({ length: maxDepth(state) - least + 1 }, (_, index) => ({ value: String(index + least), label: String(index + least) }))} /></span>
        <span className="flex items-center gap-2">Supplies<Segmented label="Supplies" value={supplies} onChange={setSupplies} options={Array.from({ length: maxSupplies(state) + 1 }, (_, index) => ({ value: String(index), label: index === 0 ? 'None' : formatCredits(index * supplyPrice(state)) }))} /></span>
        {door && <span className="flex items-center gap-2">Start at<Dropdown label="Wormhole to enter" value={door.id} options={routes.map(entry => ({ value: entry.id, label: systemName(state, entry.id), description: entry.hours > 0 ? `${formatCountdown(entry.hours * 3600)} away` : 'Fleet is here' }))} onChange={setDoorId} /></span>}
      </div>
      <CompareTable nowLabel={`${least}, no supplies`} nextLabel="This plan" rows={[
        { label: 'Away for', format: 'seconds', now: (one.hours + flight) * 3600, next: (forecast.hours + flight) * 3600, better: null },
        { label: 'Marks found', format: 'isk', now: one.isk, next: forecast.isk, better: 'higher' },
        { label: 'Research cores', format: 'count', now: one.datacores, next: forecast.datacores, better: 'higher' },
        { label: 'Shiftglass', format: 'count', now: one.morphite, next: forecast.morphite, better: 'higher' },
        { label: 'Hull damage', format: 'percent', now: one.damage, next: forecast.damage, better: 'lower' },
        { label: 'Gets through', format: 'text', now: `${one.reaches} of ${least}`, next: `${forecast.reaches} of ${depth}`, better: null },
        { label: 'Supplies cost', format: 'isk', now: 0, next: forecast.cost, better: 'lower' },
      ]} />
      <span className="font-ui text-ui-2xs text-ink-subtle">Dark space starts at wormhole {NULL_DEPTH}.</span>
    </PathItem>
  );
}

function Expeditions() {
  const { state, run } = usePaths();
  const back = useGameStore(s => s.turnBack);
  return (
    <DetailSection title="Expeditions">
      {openExpeditions(state).map(trip => {
        const next = nextLegAt(trip);
        return (
          <PathItem
            key={trip.id}
            tone="active"
            title={state.systems.fleet.fleets[trip.fleetId]?.name ?? 'Fleet'}
            detail={`Went in at ${systemName(state, trip.doorId)}`}
            action={trip.turnedAt || trip.reached >= trip.depth ? <span className="font-ui text-ui-xs text-cyan-200">On the way home</span> : !canCallBack(state) ? <span className="font-ui text-ui-xs text-ink-muted">Can’t be called back</span> : <ActionButton size="sm" tone="secondary" onClick={() => run(() => back(trip.id), 'Turning back.')}>Turn back now</ActionButton>}
          >
            <Meter value={trip.reached / trip.depth} size="md" showValue label="Wormholes" valueText={`${trip.reached} of ${trip.depth} wormholes`} />
            <FactRow facts={[
              { label: 'Home in', value: timeLeft(state, trip.returnsAt) },
              next !== null && { label: 'Next wormhole in', value: timeLeft(state, next) },
              { label: 'Marks aboard', value: formatCredits(Math.round(trip.haul.credits ?? 0)) },
            ]} />
          </PathItem>
        );
      })}
      <ExpeditionPlanner />
    </DetailSection>
  );
}

function Claims() {
  const { state, run } = usePaths();
  const claim = useGameStore(s => s.claimPocket);
  const held = claimsOf(state);
  const pockets = claimablePockets(state);
  const terms = claimTerms(state);
  const paid = held.filter(entry => !entry.free).length;
  const blocker = paid >= terms.most ? `${terms.most} claims at most` : (state.resources.credits ?? 0) < terms.cost ? 'Not enough marks' : null;
  return (
    <DetailSection title="Claims" trailing={`${paid} of ${terms.most}`}>
      {held.map(entry => (
        <PathItem key={`${entry.systemId}-${entry.beltId}`} art={<GoodArt resourceId={ORE_BELTS[entry.beltId]?.outputs[0]?.resourceId ?? ''} size={52} />} tone="active" title={ORE_BELTS[entry.beltId]?.name ?? 'Belt'} detail={placeText(state, entry.systemId)}>
          <FactRow facts={[{ label: 'Richness', value: `×${getBeltRichnessForSystem(state.galaxy, entry.beltId, entry.systemId).toFixed(2)}` }, { label: 'Ends in', value: timeLeft(state, entry.until) }]} />
        </PathItem>
      ))}
      {pockets.map(pocket => (
        <PathItem key={pocket.siteId} art={<GoodArt resourceId={ORE_BELTS[pocket.beltId].outputs[0]?.resourceId ?? ''} size={52} />} title={ORE_BELTS[pocket.beltId].name} detail={placeText(state, pocket.systemId)} action={<ActionButton size="sm" tone="solid" disabled={!!blocker} title={blocker ?? undefined} onClick={() => run(() => claim(pocket.systemId), 'Claimed.')}>{blocker ?? `Claim for ${formatCredits(terms.cost)}`}</ActionButton>}>
          <FactRow facts={[
            { label: 'Richness now', value: `×${getBeltRichnessForSystem(state.galaxy, pocket.beltId, pocket.systemId).toFixed(2)}` },
            { label: 'Claimed', value: `×${terms.richness.toFixed(2)}`, tone: 'text-emerald-300' },
            { label: 'Lasts', value: `${terms.days} days` },
          ]} />
        </PathItem>
      ))}
      {held.length + pockets.length === 0 && <QuietNote>No ore pocket to claim. Scanning turns them up.</QuietNote>}
    </DetailSection>
  );
}

/** <summary>Site chains, star charts, expeditions and claims.</summary> */
export function SurveyTab() {
  const { state } = usePaths();
  return (
    <>
      {rankOpens(state, 'chains') && <Chains />}
      {rankOpens(state, 'charts') && <Charts />}
      {rankOpens(state, 'expeditions') && <Expeditions />}
      {pairOpen(state, 'claims') && <Claims />}
      {(['chains', 'charts', 'expeditions'] as const).filter(unlock => !rankOpens(state, unlock)).map(unlock => <LockedPart key={unlock} unlock={unlock} />)}
    </>
  );
}
