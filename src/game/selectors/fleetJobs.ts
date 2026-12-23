import { LICENCES } from '@/game/licences/licences.config';
import { holds, licenceName, licenceStep } from '@/game/licences/licences.logic';
import type { GameState, PlayerFleet, TradeRouteMode } from '@/types/game.types';
import type { StarSystem, SystemSecurity } from '@/types/galaxy.types';
import { RESOURCE_REGISTRY, formatCredits, formatResourceAmount } from '@/game/resources/resourceRegistry';
import { ORE_BELTS } from '@/game/systems/mining/mining.config';
import { selectFleetSummaries, type FleetSummary } from '@/game/selectors/fleets';
import { canDispatchHaulers, canHaulFleetToHq } from '@/game/selectors/fleetActions';
import { wingRateAt } from '@/game/selectors/system';
import { exportOpportunities, tradeOpportunities, travelProfile, type TradeOpportunity } from '@/game/selectors/trade';
import { jumpsFrom } from '@/game/selectors/mapLens';
import { EXPLORE_SEARCH_JUMPS, MOVE_SEARCH_JUMPS, PATROL_SEARCH_JUMPS, TRADE_SPEND_SHARE, planTravel, usableDeposits, type LeadOrder, type LeadPayoffUnit } from '@/game/selectors/leads';
import { scanOdds, type ScanOdds } from '@/game/selectors/scans';
import { forecastSites, rolledThisCycle } from '@/game/systems/fleet/sites.logic';
import { engageRatio, patrolBounty } from '@/game/tree/mercenaryRules';
import { choosePatrolTarget, computeFleetCombatRating, getAliveNpcGroupsInSystem, pathPirateRisk, fleetSecurityRating } from '@/game/systems/combat/combat.logic';
import { costOfLoss, routeSlots } from '@/game/tree/traderRules';
import { isCharted } from '@/game/galaxy/charted';
import { getFleetMiningResourceRates } from '@/game/hooks/useResourceRates';
import { getLocalPrice } from '@/game/systems/market/market.logic';
import { unitVolumeM3 } from '@/game/resources/cargoVolume';

/** <summary>The kinds of work a fleet can be given from the map.</summary> */
export type FleetJobKind = 'mine' | 'trade' | 'haul' | 'explore' | 'patrol' | 'move';

/** <summary>The order fleet jobs are offered in.</summary> */
export const FLEET_JOB_ORDER: FleetJobKind[] = ['mine', 'trade', 'haul', 'explore', 'patrol', 'move'];

/** <summary>The name each job goes by on buttons.</summary> */
export const FLEET_JOB_LABEL: Record<FleetJobKind, string> = {
  mine: 'Mine',
  trade: 'Trade',
  haul: 'Haul home',
  explore: 'Explore',
  patrol: 'Patrol',
  move: 'Move',
};

/** <summary>The label of the mining row that counts the time the miners stop to haul ore to HQ.</summary> */
export const NET_MINE_LABEL = 'mk/h after haul trips';

/** <summary>The property each job's places are sorted by, highest first; the label matches a row of the option's comparison.</summary> */
export const JOB_SORT_LABEL: Partial<Record<FleetJobKind, string>> = {
  mine: NET_MINE_LABEL,
  trade: 'mk/h at HQ prices',
  explore: 'Marks per scan on average',
  patrol: 'Bounty',
};

/** <summary>The most places one job offers, best first.</summary> */
export const JOB_OPTION_LIMIT = 6;

/** <summary>How a comparison value is shown: text, a rate, an amount, a duration, a richness multiplier or a security level.</summary> */
export type CompareFormat = 'text' | 'isk-hour' | 'ore-hour' | 'isk' | 'seconds' | 'multiplier' | 'count' | 'percent' | 'm3' | 'security';

/** <summary>Which way a comparison value is good for the player: higher, lower, or neither.</summary> */
export type CompareBetter = 'higher' | 'lower' | null;

/** <summary>One measured property of a job option beside the same property for what the fleet does now. Null means it does not apply.</summary> */
export interface CompareRow {
  label: string;
  format: CompareFormat;
  now: number | string | null;
  next: number | string | null;
  better: CompareBetter;
}

/** <summary>One place a fleet could do a job: where, what it pays, the trip there and the order that starts it.</summary> */
export interface JobOption {
  id: string;
  kind: FleetJobKind;
  systemId: string;
  title: string;
  reason: string;
  payoff: { amount: number; unit: LeadPayoffUnit } | null;
  /** <summary>For exploring: the chance, average haul and time of a scan there.</summary> */
  odds?: ScanOdds;
  path: string[];
  legSecurity: SystemSecurity[];
  hops: number;
  travelSeconds: number;
  order: LeadOrder;
  /** <summary>Marks the job spends before it pays, such as the cargo each trade run buys.</summary> */
  upfront?: number;
  /** <summary>Facts for the preview, such as the profit of each run and the round trip.</summary> */
  facts?: { label: string; value: string }[];
  /** <summary>What the option earns each hour, valued at HQ prices; absent for one-off jobs.</summary> */
  iskPerHour?: number;
  /** <summary>Seconds for one full loop of a repeating job, such as a trade run.</summary> */
  roundTripSeconds?: number;
  /** <summary>Strength of the pirates a patrol would fight.</summary> */
  targetStrength?: number;
  /** <summary>For mining: marks per hour once the time the miners stop to haul ore to HQ is counted.</summary> */
  netIskPerHour?: number;
  /** <summary>For mining: one-way flight time from the place to HQ.</summary> */
  hqSeconds?: number | null;
  /** <summary>The option measured against what the fleet does now, row by row.</summary> */
  compare?: CompareRow[];
}

/** <summary>One job for one fleet: the places worth doing it, best first, or why the fleet cannot do it yet.</summary> */
export interface FleetJob {
  kind: FleetJobKind;
  label: string;
  options: JobOption[];
  locked: string | null;
  /** <summary>The lock reason in two or three words, for a button's sub-line; null when the job is open.</summary> */
  lockedShort: string | null;
}

/** <summary>What a fleet is doing now, measured the same way as a job option, so options can be compared with it.</summary> */
export interface FleetBaseline {
  doing: string;
  beltId: string | null;
  security: SystemSecurity | null;
  richness: number | null;
  oreHour: number;
  iskHour: number | null;
  hqSeconds: number | null;
}

interface JobContext {
  state: GameState;
  systems: StarSystem[];
  byId: Map<string, StarSystem>;
  fleet: PlayerFleet;
  summary: FleetSummary;
  jumps: ReadonlyMap<string, number>;
  onlySystemId: string | null;
  baseline: FleetBaseline;
}

function nameOf(context: JobContext, systemId: string): string {
  return context.byId.get(systemId)?.name ?? systemId;
}

function jumpsWord(hops: number): string {
  if (hops === 0) return 'here';
  return hops === 1 ? '1 jump away' : `${hops} jumps away`;
}

function goodName(resourceId: string): string {
  return RESOURCE_REGISTRY[resourceId]?.name ?? resourceId;
}

function trip(context: JobContext, toId: string) {
  if (toId === context.summary.systemId) return { path: [toId], legSecurity: [] as SystemSecurity[], hops: 0, travelSeconds: 0 };
  return planTravel(context.state, context.systems, context.fleet.id, context.summary.systemId, toId);
}

function stateWithFleetAt(state: GameState, fleet: PlayerFleet, systemId: string): GameState {
  if (fleet.currentSystemId === systemId && !fleet.fleetOrder) return state;
  const ships = { ...state.systems.fleet.ships };
  for (const shipId of fleet.shipIds) {
    const ship = ships[shipId];
    if (ship) ships[shipId] = { ...ship, systemId, activity: 'idle', assignedBeltId: undefined };
  }
  return {
    ...state,
    systems: {
      ...state.systems,
      fleet: {
        ...state.systems.fleet,
        ships,
        fleets: { ...state.systems.fleet.fleets, [fleet.id]: { ...fleet, currentSystemId: systemId, fleetOrder: null } },
      },
    },
  };
}

function miningWingIds(fleet: PlayerFleet): string[] {
  return (fleet.wings ?? []).filter(wing => wing.type === 'mining' && !wing.isDispatched && wing.shipIds.length > 0).map(wing => wing.id);
}

function wingBeltIn(state: GameState, fleet: PlayerFleet, wingId: string, systemId: string): string | null {
  const wing = fleet.wings?.find(candidate => candidate.id === wingId);
  for (const shipId of wing?.shipIds ?? []) {
    const ship = state.systems.fleet.ships[shipId];
    if (ship?.systemId === systemId && ship.activity === 'mining' && ship.assignedBeltId) return ship.assignedBeltId;
  }
  return null;
}

function inScope(context: JobContext, systemId: string): boolean {
  return !context.onlySystemId || context.onlySystemId === systemId;
}

function mineJob(context: JobContext): FleetJob {
  const { state, fleet } = context;
  const wingIds = miningWingIds(fleet);
  const base = { kind: 'mine' as const, label: FLEET_JOB_LABEL.mine };
  if (wingIds.length === 0) return { ...base, options: [], locked: 'Needs a mining wing with a ship that can mine.', lockedShort: 'needs a miner' };
  const wingId = wingIds[0];
  const options: JobOption[] = [];
  for (const [systemId, hops] of context.jumps) {
    if (hops > MOVE_SEARCH_JUMPS || !inScope(context, systemId)) continue;
    const system = context.byId.get(systemId);
    if (!system || !isCharted(state.galaxy, systemId) || !system.bodies.some(body => body.beltIds.length > 0)) continue;
    const working = wingBeltIn(state, fleet, wingId, systemId);
    const deposits = usableDeposits(state, system).filter(deposit => deposit.beltId !== working).sort((a, b) => b.richness - a.richness).slice(0, 2);
    if (deposits.length === 0) continue;
    const there = stateWithFleetAt(state, fleet, systemId);
    let best: { name: string; beltId: string; rate: number } | null = null;
    for (const deposit of deposits) {
      const rate = wingRateAt(there, fleet.id, wingId, deposit.beltId) ?? 0;
      if (rate > 0 && (!best || rate > best.rate)) best = { name: deposit.name, beltId: deposit.beltId, rate };
    }
    if (!best) continue;
    const route = trip(context, systemId);
    if (!route) continue;
    const hqSystemId = state.systems.factions.homeStationSystemId;
    const iskPerHour = hqSystemId ? best.rate * 3600 * beltValuePerOre(state, best.beltId, hqSystemId) : 0;
    const now = context.summary.oreRate;
    const change = now > 0 ? Math.round((best.rate / now - 1) * 100) : null;
    const compare = change === null ? '' : change >= 3 ? ` That is ${change}% more ore than it mines now.` : change <= -3 ? ` That is ${-change}% less ore than it mines now.` : ' About what it mines now.';
    options.push({
      id: `mine|${fleet.id}|${best.beltId}|${systemId}`,
      kind: 'mine',
      systemId,
      title: hops === 0 ? `Mine ${best.name}` : `Mine ${best.name} in ${system.name}`,
      reason: (hops === 0 ? `${best.name} is right here in ${system.name}.` : `${jumpsWord(route.hops).replace(/^./, letter => letter.toUpperCase())}. The fleet starts mining as soon as it arrives.`) + compare,
      payoff: { amount: best.rate * 3600, unit: 'ore-hour' },
      iskPerHour,
      ...route,
      order: { type: 'mineAt', fleetId: fleet.id, wingId, beltId: best.beltId, systemId },
    });
  }
  options.sort((a, b) => (b.iskPerHour ?? 0) - (a.iskPerHour ?? 0) || a.travelSeconds - b.travelSeconds);
  const shortlist = options.slice(0, JOB_OPTION_LIMIT * 2);
  for (const option of shortlist) {
    if (option.order.type !== 'mineAt') continue;
    option.hqSeconds = secondsToHq(state, context.systems, fleet.id, option.systemId);
    option.netIskPerHour = netMiningIskHour(context, option.iskPerHour ?? 0, option.payoff?.amount ?? 0, option.order.beltId, option.hqSeconds);
  }
  shortlist.sort((a, b) => (b.netIskPerHour ?? 0) - (a.netIskPerHour ?? 0) || a.travelSeconds - b.travelSeconds);
  options.splice(0, options.length, ...shortlist);
  return { ...base, options: options.slice(0, JOB_OPTION_LIMIT), ...(options.length === 0 ? { locked: 'No free belt it can mine within reach.', lockedShort: 'no free belt' } : { locked: null, lockedShort: null }) };
}

function tradeJob(context: JobContext): FleetJob {
  const { state, systems, fleet, summary } = context;
  const base = { kind: 'trade' as const, label: FLEET_JOB_LABEL.trade };
  const routeStep = licenceStep(state, 'trade-routes');
  if (routeStep === 0) return { ...base, options: [], locked: 'Trade routes need the Trade routes licence.', lockedShort: 'needs a licence' };
  const routes = state.systems.fleet.tradeRoutes ?? [];
  const current = routes.find(route => route.enabled && route.fleetId === fleet.id);
  if (current) return { ...base, options: [], locked: `Already flying the ${current.name} route.`, lockedShort: 'on a route' };
  if (routes.length >= routeSlots(state)) {
    const locked = routeStep >= LICENCES['trade-routes'].steps.length ? 'Every route slot is in use.' : `Every route slot is in use. ${licenceName({ id: 'trade-routes', step: routeStep + 1 })} adds one.`;
    return { ...base, options: [], locked, lockedShort: 'slots full' };
  }
  const hqSystemId = state.systems.factions.homeStationSystemId;
  const only = context.onlySystemId ? { toSystemId: context.onlySystemId } : {};
  const runs: { run: TradeOpportunity; mode: TradeRouteMode }[] = tradeOpportunities(state, summary.systemId, fleet.id, systems, JOB_OPTION_LIMIT, only)
    .map(run => ({ run, mode: 'trade' as const }));
  if (hqSystemId) {
    for (const run of exportOpportunities(state, fleet.id, systems, context.onlySystemId ? 40 : JOB_OPTION_LIMIT)) {
      if (inScope(context, run.toSystemId)) runs.push({ run, mode: 'export' });
    }
  }
  const credits = state.resources.credits ?? 0;
  const guard = fleetSecurityRating(state, fleet.id);
  const options: JobOption[] = [];
  for (const { run, mode } of runs) {
    let amount = run.amount;
    let perHour = run.iskPerHour;
    if (mode !== 'export' && run.buyPrice > 0) {
      const affordable = Math.floor(credits * TRADE_SPEND_SHARE / run.buyPrice);
      if (affordable < amount) {
        perHour = amount > 0 ? perHour * affordable / amount : 0;
        amount = affordable;
      }
    }
    const loss = pathPirateRisk(state, run.path, guard).lossShare;
    if (loss > 0 && run.roundTripSeconds > 0) perHour -= run.buyPrice * amount * costOfLoss(state, loss) * 3600 / run.roundTripSeconds;
    if (amount <= 0 || perHour <= 0) continue;
    const good = goodName(run.resourceId);
    const to = nameOf(context, run.toSystemId);
    const from = nameOf(context, run.fromSystemId);
    const upfront = mode === 'export' ? 0 : run.buyPrice * amount;
    const route = trip(context, run.toSystemId);
    options.push({
      id: `trade|${fleet.id}|${mode}|${run.resourceId}|${run.toSystemId}`,
      kind: 'trade',
      systemId: run.toSystemId,
      title: mode === 'export' ? `Sell ${good} in ${to}` : `${good} from ${from} to ${to}`,
      reason: mode === 'export'
        ? `${summary.name} loads ${good} at HQ, flies to ${to}, sells it and comes back. It repeats until you stop it.`
        : `${summary.name} buys ${good} in ${from}, sells it in ${to} and comes back. It repeats until you stop it.`,
      payoff: { amount: perHour, unit: 'isk-hour' },
      iskPerHour: perHour,
      roundTripSeconds: run.roundTripSeconds,
      path: run.path,
      legSecurity: route?.legSecurity ?? [],
      hops: run.hops,
      travelSeconds: route?.travelSeconds ?? run.roundTripSeconds / 2,
      upfront,
      facts: [
        { label: 'Each run', value: `+${formatCredits(Math.round(run.profitPerRun * (amount / Math.max(1, run.amount))))}` },
        { label: 'Round trip', value: formatSeconds(run.roundTripSeconds) },
        { label: 'Carries', value: `${Math.round(amount).toLocaleString()} ${good}` },
        { label: 'Spends first', value: upfront > 0 ? `${formatCredits(Math.round(upfront))}` : 'Nothing' },
      ],
      order: {
        type: 'trade',
        fleetId: fleet.id,
        fromSystemId: run.fromSystemId,
        toSystemId: run.toSystemId,
        resourceId: run.resourceId,
        amountPerRun: amount,
        mode,
        name: mode === 'export' ? `${good} to ${to}` : `${good}, ${from} to ${to}`,
      },
    });
  }
  options.sort((a, b) => (b.payoff?.amount ?? 0) - (a.payoff?.amount ?? 0));
  const unique = options.filter((option, index) => options.findIndex(other => other.systemId === option.systemId) === index);
  return { ...base, options: unique.slice(0, JOB_OPTION_LIMIT), ...(unique.length === 0 ? { locked: 'No run pays from here right now. Chart more markets to find one.', lockedShort: 'nothing pays' } : { locked: null, lockedShort: null }) };
}

function haulJob(context: JobContext): FleetJob {
  const { state, fleet, summary } = context;
  const base = { kind: 'haul' as const, label: FLEET_JOB_LABEL.haul };
  const hqSystemId = state.systems.factions.homeStationSystemId;
  if (!hqSystemId) return { ...base, options: [], locked: 'Needs an HQ.', lockedShort: 'no HQ' };
  if (summary.holdUsed <= 0) return { ...base, options: [], locked: 'The hold is empty.', lockedShort: 'hold empty' };
  const dispatch = canDispatchHaulers(state, fleet.id);
  if (!dispatch && summary.systemId === hqSystemId) return { ...base, options: [], locked: 'It is at HQ already. The hold unloads here when it fills.', lockedShort: 'not needed at HQ' };
  if (!dispatch && !canHaulFleetToHq(state, fleet.id)) return { ...base, options: [], locked: 'It cannot fly home while it is busy.', lockedShort: 'busy' };
  const route = trip(context, hqSystemId) ?? { path: [hqSystemId], legSecurity: [], hops: 0, travelSeconds: 0 };
  return {
    ...base,
    locked: null,
    lockedShort: null,
    options: [{
      id: `haul|${fleet.id}`,
      kind: 'haul',
      systemId: hqSystemId,
      title: dispatch ? 'Send the haulers home' : 'Haul the ore home',
      reason: dispatch ? 'The haulers carry the ore to HQ while the miners keep working.' : 'The whole fleet flies the ore to HQ, unloads it and comes back.',
      payoff: { amount: summary.holdUsed, unit: 'cargo' },
      ...route,
      order: dispatch ? { type: 'dispatch', fleetId: fleet.id } : { type: 'haul', fleetId: fleet.id },
    }],
  };
}

function exploreJob(context: JobContext): FleetJob {
  const { state, fleet } = context;
  const base = { kind: 'explore' as const, label: FLEET_JOB_LABEL.explore };
  if (!state.unlocks['system-exploration']) return { ...base, options: [], locked: 'Exploration needs the Scanning licence.', lockedShort: 'needs a licence' };
  const options: JobOption[] = [];
  for (const [systemId, hops] of context.jumps) {
    if (hops > EXPLORE_SEARCH_JUMPS || rolledThisCycle(state, systemId, state.lastUpdatedAt) || !inScope(context, systemId)) continue;
    const system = context.byId.get(systemId);
    if (!system) continue;
    const forecast = forecastSites(state, fleet, system.security, system.id);
    if (forecast.workable <= 0) continue;
    const route = trip(context, systemId);
    if (!route) continue;
    const odds = scanOdds(state, fleet, system);
    const charted = isCharted(state.galaxy, systemId);
    options.push({
      id: `explore|${fleet.id}|${systemId}`,
      kind: 'explore',
      systemId,
      title: hops === 0 ? `Scan ${system.name}` : `Explore ${system.name}`,
      reason: `Fresh signals ${jumpsWord(route.hops)}${charted ? '' : ', and the system is uncharted'}. The fleet scans them and works the sites it can.`,
      payoff: { amount: odds.worth, unit: 'find' },
      odds,
      ...route,
      order: { type: 'explore', fleetId: fleet.id, systemId },
    });
  }
  options.sort((a, b) => (b.payoff?.amount ?? 0) - (a.payoff?.amount ?? 0) || a.travelSeconds - b.travelSeconds);
  return { ...base, options: options.slice(0, JOB_OPTION_LIMIT), ...(options.length === 0 ? { locked: 'Every system in reach was scanned this cycle.', lockedShort: 'all scanned' } : { locked: null, lockedShort: null }) };
}

function patrolJob(context: JobContext): FleetJob {
  const { state, fleet } = context;
  const base = { kind: 'patrol' as const, label: FLEET_JOB_LABEL.patrol };
  if (!holds(state, 'patrol')) return { ...base, options: [], locked: 'Patrols need the Patrols licence.', lockedShort: 'needs a licence' };
  const rating = computeFleetCombatRating(state, fleet.id);
  if (rating <= 0) return { ...base, options: [], locked: 'Needs ships that can fight.', lockedShort: 'no combat ships' };
  const options: JobOption[] = [];
  let weakest = Infinity;
  for (const [systemId, hops] of context.jumps) {
    if (hops > PATROL_SEARCH_JUMPS || (hops > 0 && !isCharted(state.galaxy, systemId)) || !inScope(context, systemId)) continue;
    const system = context.byId.get(systemId);
    if (!system || system.security === 'highsec') continue;
    const groups = getAliveNpcGroupsInSystem(state, systemId);
    for (const group of groups) weakest = Math.min(weakest, group.strength);
    const target = choosePatrolTarget(rating, groups, engageRatio(state));
    if (!target) continue;
    const route = trip(context, systemId);
    if (!route) continue;
    options.push({
      id: `patrol|${fleet.id}|${systemId}`,
      kind: 'patrol',
      systemId,
      title: `Patrol ${system.name}`,
      reason: `The ${target.name} (strength ${target.strength}) are ${jumpsWord(route.hops)}. The fleet only engages groups it can beat.`,
      payoff: { amount: patrolBounty(state, fleet, target, rating), unit: 'isk' },
      targetStrength: target.strength,
      ...route,
      order: { type: 'patrol', fleetId: fleet.id, systemId },
    });
  }
  options.sort((a, b) => (b.payoff?.amount ?? 0) - (a.payoff?.amount ?? 0) || a.travelSeconds - b.travelSeconds);
  const locked = options.length > 0 ? null : Number.isFinite(weakest)
    ? `Rating ${Math.round(rating)}. The weakest pirates in reach are ${weakest}.`
    : 'No pirates in reach right now.';
  const lockedShort = options.length > 0 ? null : Number.isFinite(weakest) ? 'too weak' : 'no pirates near';
  return { ...base, options: options.slice(0, JOB_OPTION_LIMIT), locked, lockedShort };
}

function moveJob(): FleetJob {
  return { kind: 'move', label: FLEET_JOB_LABEL.move, options: [], locked: null, lockedShort: null };
}

/** <summary>A seconds count as a short duration such as "5m 04s" or "1h 20m".</summary> */
export function formatSeconds(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}

/**
 * <summary>Every job a fleet can be given from the map, each with the places worth doing it, best first, or the reason it is locked. Move is always open and has no list: any system is a place to move to.</summary>
 * <param name="systems">Every system in the galaxy.</param>
 * <param name="fleetId">The fleet to plan for.</param>
 * <param name="onlySystemId">When given, only places in this one system are considered.</param>
 * <returns>Jobs in FLEET_JOB_ORDER, or none when the fleet is missing or has no ships.</returns>
 */
export function selectFleetJobs(state: GameState, systems: StarSystem[], fleetId: string, onlySystemId: string | null = null): FleetJob[] {
  const fleet = state.systems.fleet.fleets[fleetId];
  const summary = selectFleetSummaries(state).find(candidate => candidate.id === fleetId);
  if (!fleet || !summary || summary.shipCount === 0) return [];
  const profile = travelProfile(state, fleetId);
  const byId = new Map(systems.map(system => [system.id, system]));
  const context: JobContext = {
    state,
    systems,
    byId,
    fleet,
    summary,
    jumps: jumpsFrom(systems, summary.systemId, profile.jumpRangeLY),
    onlySystemId,
    baseline: fleetBaseline(state, systems, byId, fleet, summary),
  };
  return [mineJob(context), tradeJob(context), haulJob(context), exploreJob(context), patrolJob(context), moveJob()]
    .map(job => ({ ...job, options: job.options.map(option => ({ ...option, compare: compareRows(context, option) })) }));
}

const SECURITY_RANK: Record<SystemSecurity, number> = { highsec: 0, lowsec: 1, nullsec: 2 };

/** <summary>The most dangerous security level in a list, or null for an empty list.</summary> */
export function worstSecurity(levels: SystemSecurity[]): SystemSecurity | null {
  return levels.reduce<SystemSecurity | null>((worst, level) => (!worst || SECURITY_RANK[level] > SECURITY_RANK[worst] ? level : worst), null);
}

/** <summary>Orders security levels from safest to most dangerous, for comparing them.</summary> */
export function securityRank(level: SystemSecurity): number {
  return SECURITY_RANK[level];
}

function beltValuePerOre(state: GameState, beltId: string, hqSystemId: string): number {
  const outputs = ORE_BELTS[beltId]?.outputs ?? [];
  const total = outputs.reduce((sum, output) => sum + output.baseRate, 0);
  if (total <= 0) return 0;
  return outputs.reduce((sum, output) => sum + output.baseRate * getLocalPrice(state, output.resourceId, hqSystemId), 0) / total;
}

function oreVolume(beltId: string): number {
  const outputs = ORE_BELTS[beltId]?.outputs ?? [];
  const total = outputs.reduce((sum, output) => sum + output.baseRate, 0);
  return total > 0 ? outputs.reduce((sum, output) => sum + output.baseRate * unitVolumeM3(output.resourceId), 0) / total : 1;
}

/** <summary>The share of time a fleet that hauls its own ore spends mining: the hold's fill time against fill time plus the trip to HQ and back. 1 for a fleet with haulers or one mining at HQ.</summary> */
function miningUptime(holdM3: number, hasHaulers: boolean, oreHour: number, beltId: string, hqSeconds: number | null): number {
  if (hasHaulers || !hqSeconds || oreHour <= 0 || holdM3 <= 0) return 1;
  const fill = holdM3 / (oreHour / 3600 * Math.max(oreVolume(beltId), 1e-6));
  return fill / (fill + hqSeconds * 2);
}

function hasHaulingWing(fleet: PlayerFleet): boolean {
  return (fleet.wings ?? []).some(wing => wing.type === 'hauling' && wing.shipIds.length > 0);
}

function netMiningIskHour(context: JobContext, iskHour: number, oreHour: number, beltId: string, hqSeconds: number | null): number {
  return iskHour * miningUptime(context.summary.holdCapacity, hasHaulingWing(context.fleet), oreHour, beltId, hqSeconds);
}

function secondsToHq(state: GameState, systems: StarSystem[], fleetId: string, fromId: string): number | null {
  const hqSystemId = state.systems.factions.homeStationSystemId;
  if (!hqSystemId) return null;
  if (fromId === hqSystemId) return 0;
  return planTravel(state, systems, fleetId, fromId, hqSystemId)?.travelSeconds ?? null;
}

function cycleBaseline(state: GameState, systems: StarSystem[], byId: Map<string, StarSystem>, fleet: PlayerFleet): FleetBaseline | null {
  const originId = fleet.miningOriginSystemId;
  const hqSystemId = state.systems.factions.homeStationSystemId;
  if (!originId || !hqSystemId) return null;
  const ships = state.systems.fleet.ships;
  for (const wing of fleet.wings ?? []) {
    if (wing.type !== 'mining') continue;
    const beltId = wing.shipIds.map(id => ships[id]?.assignedBeltId).find((id): id is string => !!id);
    if (!beltId) continue;
    const origin = byId.get(originId);
    const perSecond = wingRateAt(stateWithFleetAt(state, fleet, originId), fleet.id, wing.id, beltId) ?? 0;
    return {
      doing: `Mining ${ORE_BELTS[beltId]?.name ?? 'a belt'} (hauling now)`,
      beltId,
      security: origin?.security ?? null,
      richness: origin ? usableDeposits(state, origin).find(deposit => deposit.beltId === beltId)?.richness ?? null : null,
      oreHour: perSecond * 3600,
      iskHour: perSecond * 3600 * beltValuePerOre(state, beltId, hqSystemId),
      hqSeconds: secondsToHq(state, systems, fleet.id, originId),
    };
  }
  return null;
}

function fleetBaseline(state: GameState, systems: StarSystem[], byId: Map<string, StarSystem>, fleet: PlayerFleet, summary: FleetSummary): FleetBaseline {
  const ships = state.systems.fleet.ships;
  const miner = fleet.shipIds.map(id => ships[id]).find(ship => ship?.activity === 'mining' && ship.assignedBeltId);
  const route = (state.systems.fleet.tradeRoutes ?? []).find(candidate => candidate.enabled && candidate.fleetId === fleet.id);
  if (!miner && !route && !fleet.combatOrder && !fleet.isScanning) {
    const cycle = cycleBaseline(state, systems, byId, fleet);
    if (cycle) return cycle;
  }
  const system = byId.get(summary.systemId);
  let richness: number | null = null;
  if (miner?.assignedBeltId && system) richness = usableDeposits(state, system).find(deposit => deposit.beltId === miner.assignedBeltId)?.richness ?? null;
  const doing = route ? `Route: ${route.name}`
    : fleet.combatOrder ? `Fighting (${fleet.combatOrder.type})`
      : fleet.isScanning ? 'Exploring'
        : miner?.assignedBeltId ? `Mining ${ORE_BELTS[miner.assignedBeltId]?.name ?? 'a belt'}`
          : fleet.fleetOrder ? `Flying to ${byId.get(fleet.fleetOrder.destinationSystemId)?.name ?? 'a system'}`
            : 'Idle';
  return {
    doing,
    beltId: miner?.assignedBeltId ?? null,
    security: system?.security ?? null,
    richness,
    oreHour: summary.oreRate * 3600,
    iskHour: route ? null : fleetOreIncomePerHour(state, fleet.id),
    hqSeconds: secondsToHq(state, systems, fleet.id, summary.systemId),
  };
}

function compareRows(context: JobContext, option: JobOption): CompareRow[] {
  const { baseline, state } = context;
  const destination = context.byId.get(option.systemId)?.security;
  const security = worstSecurity([...option.legSecurity, ...(destination ? [destination] : [])]);
  const doing: CompareRow = { label: 'Doing', format: 'text', now: baseline.doing, next: option.title, better: null };
  const value: CompareRow = { label: 'mk/h at HQ prices', format: 'isk-hour', now: baseline.iskHour, next: option.iskPerHour ?? null, better: 'higher' };
  const tripThere: CompareRow = { label: 'Trip there', format: 'seconds', now: null, next: option.travelSeconds, better: 'lower' };
  const danger: CompareRow = { label: 'Worst security', format: 'security', now: baseline.security, next: security, better: 'lower' };
  if (option.kind === 'mine' && option.order.type === 'mineAt') {
    const system = context.byId.get(option.systemId);
    const beltId = option.order.beltId;
    const richness = system ? usableDeposits(state, system).find(deposit => deposit.beltId === beltId)?.richness ?? null : null;
    const nowNet = baseline.beltId && baseline.iskHour !== null ? netMiningIskHour(context, baseline.iskHour, baseline.oreHour, baseline.beltId, baseline.hqSeconds) : baseline.iskHour;
    return [
      doing,
      { label: 'Belt richness', format: 'multiplier', now: baseline.richness, next: richness, better: 'higher' },
      { label: 'Ore/h while mining', format: 'ore-hour', now: baseline.oreHour, next: option.payoff?.amount ?? null, better: 'higher' },
      { ...value, label: 'mk/h while mining' },
      { label: 'Trip to HQ', format: 'seconds', now: baseline.hqSeconds, next: option.hqSeconds ?? secondsToHq(state, context.systems, context.fleet.id, option.systemId), better: 'lower' },
      { label: NET_MINE_LABEL, format: 'isk-hour', now: nowNet, next: option.netIskPerHour ?? null, better: 'higher' },
      tripThere,
      danger,
    ];
  }
  if (option.kind === 'trade') {
    return [
      doing,
      value,
      { label: 'Spends first', format: 'isk', now: 0, next: option.upfront ?? 0, better: 'lower' },
      { label: 'Round trip', format: 'seconds', now: null, next: option.roundTripSeconds ?? null, better: 'lower' },
      tripThere,
      danger,
    ];
  }
  if (option.kind === 'explore') {
    return [
      doing,
      value,
      { label: 'Marks per scan on average', format: 'isk', now: null, next: option.payoff?.amount ?? 0, better: 'higher' },
      { label: 'Average research cores', format: 'count', now: null, next: option.odds?.datacores ?? 0, better: 'higher' },
      { label: 'Chance of a find', format: 'percent', now: null, next: (option.odds?.chance ?? 0) * 100, better: 'higher' },
      { label: 'Time to scan a signal', format: 'seconds', now: null, next: option.odds?.seconds ?? null, better: 'lower' },
      tripThere,
      danger,
    ];
  }
  if (option.kind === 'patrol') {
    return [
      doing,
      value,
      { label: 'Bounty', format: 'isk', now: null, next: option.payoff?.amount ?? 0, better: 'higher' },
      { label: 'Strength: you / pirates', format: 'count', now: Math.round(computeFleetCombatRating(state, context.fleet.id)), next: option.targetStrength ?? null, better: null },
      tripThere,
      danger,
    ];
  }
  if (option.kind === 'haul') {
    return [doing, { label: 'Hold', format: 'm3', now: context.summary.holdUsed, next: 0, better: null }, { label: 'Trip to HQ', format: 'seconds', now: null, next: option.travelSeconds, better: 'lower' }, danger];
  }
  return [doing, value, tripThere, danger];
}

/**
 * <summary>What a fleet gives up by taking a new job: the mining, route, scanning or fighting it is doing now. Haul trips and moving within the same work give up nothing worth a warning.</summary>
 * <param name="fleetId">The fleet being given the job.</param>
 * <param name="kind">The job it would take.</param>
 * <param name="systemId">Where it would do the job.</param>
 * <returns>A short label for the preview, such as "Stops: mining Ferrock Belt · −17.3K ore/h", or null when the fleet loses nothing.</returns>
 */
export function jobCost(state: GameState, fleetId: string, kind: FleetJobKind, systemId: string): string | null {
  const fleet = state.systems.fleet.fleets[fleetId];
  if (!fleet || kind === 'haul') return null;
  const route = (state.systems.fleet.tradeRoutes ?? []).find(candidate => candidate.enabled && candidate.fleetId === fleetId);
  if (route) return `Pauses: route ${route.name}`;
  if (fleet.combatOrder && kind !== 'patrol') return `Stops: ${fleet.combatOrder.type}`;
  if (fleet.isScanning && kind !== 'explore') return 'Stops: exploring';
  const ships = state.systems.fleet.ships;
  const mining = fleet.shipIds.map(id => ships[id]).filter(ship => ship?.activity === 'mining' && ship.assignedBeltId);
  if (mining.length === 0) return null;
  if (kind === 'mine' && systemId === fleet.currentSystemId) return null;
  const rate = selectFleetSummaries(state).find(summary => summary.id === fleetId)?.oreRate ?? 0;
  const beltId = mining[0]?.assignedBeltId ?? '';
  const belt = ORE_BELTS[beltId]?.name ?? 'its belt';
  return `Stops: mining ${belt}${rate > 0 ? ` · −${formatResourceAmount(Math.round(rate * 3600), 0)} ore/h` : ''}`;
}

/**
 * <summary>What a fleet's mining is worth: the ore it pulls each hour, valued at HQ's market prices.</summary>
 * <returns>marks per hour; 0 for a fleet that is not mining or a corporation with no HQ.</returns>
 */
export function fleetOreIncomePerHour(state: GameState, fleetId: string): number {
  const fleet = state.systems.fleet.fleets[fleetId];
  const hqSystemId = state.systems.factions.homeStationSystemId;
  if (!fleet || !hqSystemId) return 0;
  const members = new Set(fleet.shipIds);
  const ships = Object.fromEntries(Object.entries(state.systems.fleet.ships).filter(([shipId]) => members.has(shipId)));
  const rates = getFleetMiningResourceRates({ ...state, systems: { ...state.systems, fleet: { ...state.systems.fleet, ships } } });
  let total = 0;
  for (const [resourceId, perSecond] of Object.entries(rates)) total += perSecond * 3600 * getLocalPrice(state, resourceId, hqSystemId);
  return total;
}

/**
 * <summary>What a fleet is doing now, measured as a baseline for comparisons. A fleet hauling between mining runs is measured by the belt it returns to.</summary>
 * <returns>The baseline, or null when the fleet is missing or has no ships.</returns>
 */
export function selectFleetBaseline(state: GameState, systems: StarSystem[], fleetId: string): FleetBaseline | null {
  const fleet = state.systems.fleet.fleets[fleetId];
  const summary = selectFleetSummaries(state).find(candidate => candidate.id === fleetId);
  if (!fleet || !summary || summary.shipCount === 0) return null;
  return fleetBaseline(state, systems, new Map(systems.map(system => [system.id, system])), fleet, summary);
}

/** <summary>A mining fleet's cycle without and with a hauling wing: how long the hold takes to fill, the trip to HQ and back that stops mining, and the share of time spent mining.</summary> */
export interface HaulerGain {
  holdM3: number;
  fillSeconds: number;
  roundTripSeconds: number;
  uptime: number;
  oreHour: number;
  iskHour: number;
  compare: CompareRow[];
}

/**
 * <summary>Measures what a hauling wing would add to a mining fleet that hauls its own ore: today the miners stop for every trip to HQ, with haulers they keep mining.</summary>
 * <returns>The gain, or null when the fleet is not on a mining cycle, already mines at HQ, or already has haulers.</returns>
 */
export function haulerGain(state: GameState, systems: StarSystem[], fleetId: string): HaulerGain | null {
  const fleet = state.systems.fleet.fleets[fleetId];
  const summary = selectFleetSummaries(state).find(candidate => candidate.id === fleetId);
  const baseline = selectFleetBaseline(state, systems, fleetId);
  if (!fleet || !summary || !baseline?.beltId || baseline.oreHour <= 0 || !baseline.hqSeconds || summary.holdCapacity <= 0) return null;
  if ((fleet.wings ?? []).some(wing => wing.type === 'hauling' && wing.shipIds.length > 0)) return null;
  const outputs = ORE_BELTS[baseline.beltId]?.outputs ?? [];
  const total = outputs.reduce((sum, output) => sum + output.baseRate, 0);
  const volumePerOre = total > 0 ? outputs.reduce((sum, output) => sum + output.baseRate * unitVolumeM3(output.resourceId), 0) / total : 1;
  const fillSeconds = summary.holdCapacity / (baseline.oreHour / 3600 * Math.max(volumePerOre, 1e-6));
  const roundTripSeconds = baseline.hqSeconds * 2;
  const uptime = fillSeconds / (fillSeconds + roundTripSeconds);
  const iskHour = baseline.iskHour ?? 0;
  return {
    holdM3: summary.holdCapacity,
    fillSeconds,
    roundTripSeconds,
    uptime,
    oreHour: baseline.oreHour,
    iskHour,
    compare: [
      { label: 'Time mining', format: 'percent', now: uptime * 100, next: 100, better: 'higher' },
      { label: 'Ore/h (average)', format: 'ore-hour', now: baseline.oreHour * uptime, next: baseline.oreHour, better: 'higher' },
      { label: 'mk/h at HQ prices', format: 'isk-hour', now: iskHour * uptime, next: iskHour, better: 'higher' },
      { label: 'Hold fills in', format: 'seconds', now: fillSeconds, next: fillSeconds, better: null },
      { label: 'Mining stops per trip', format: 'seconds', now: roundTripSeconds, next: 0, better: 'lower' },
    ],
  };
}
