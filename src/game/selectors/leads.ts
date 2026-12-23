import type { LicenceId } from '@/types/licence.types';
import { holds } from '@/game/licences/licences.logic';
import { jobBlocker } from '@/game/paths/fleetJobs';
import { pathLeads } from '@/game/selectors/pathLeads';
import { beltRespawnAtIn } from '@/game/systems/mining/beltKeys';
import type { GameState, TradeRoute, TradeRouteChange, TradeRouteMode, WingType } from '@/types/game.types';
import type { StarSystem, SystemSecurity } from '@/types/galaxy.types';
import { systemsById } from '@/game/galaxy/jumpGraph';
import { findRoute } from '@/game/galaxy/route.logic';
import { planPost } from '@/game/systems/factions/posts';
import { DATACORE_IDS, RESOURCE_REGISTRY, formatCredits } from '@/game/resources/resourceRegistry';
import { estimatePathSeconds } from '@/game/systems/fleet/fleet.orders';
import { selectFleetSummaries, type FleetSummary } from '@/game/selectors/fleets';
import { HAUL_PROMPT_FRACTION, canDispatchHaulers, canHaulFleetToHq } from '@/game/selectors/fleetActions';
import { beltDeposits, readyMiningWings, wingRateAt, type BeltDeposit } from '@/game/selectors/system';
import { exportOpportunities, importOpportunities, tradeOpportunities, travelProfile, type TradeOpportunity } from '@/game/selectors/trade';
import { bestRunsNearby } from '@/game/selectors/runSearch';
import { jumpsFrom } from '@/game/selectors/mapLens';
import { routeLossCause } from '@/game/selectors/routeHealth';
import { forecastRouteRun, routeResumeMs } from '@/game/systems/market/market.logic';
import { KIND_WEIGHT } from '@/game/selectors/leadWeights';
import { growthLeads } from '@/game/selectors/growthLeads';
import { focusGrowthLeads, otherLineLicenceLeads } from '@/game/selectors/focusLeads';
import { FOCUS_IDS, corpFocuses, type FocusId } from '@/game/focus/focus.config';
import { bestPatrolStop, nextSurveyStop, patrolReach } from '@/game/systems/fleet/roaming.logic';
import { computeFleetCombatRating, fleetSecurityRating, pathPirateRisk } from '@/game/systems/combat/combat.logic';
import { costOfLoss, routeSlots } from '@/game/tree/traderRules';
import { cargoValue, miningPirateRisk, miningShipsAtWork } from '@/game/systems/combat/piracy.logic';
import { getFleetStorageCapacity } from '@/game/systems/fleet/wings.logic';
import { ORE_BELTS } from '@/game/systems/mining/mining.config';
import { scanOdds, type ScanOdds } from '@/game/selectors/scans';
import { forecastSites, isSiteWaiting, rolledThisCycle, siteGuardian, systemWorkedOut, type SiteForecast } from '@/game/systems/fleet/sites.logic';
import { patrolBounty, regroupSeconds } from '@/game/tree/mercenaryRules';
import { avoidsGuards, siteMargin } from '@/game/tree/siteRules';

/** <summary>What a lead suggests doing.</summary> */
export type LeadKind = 'mine' | 'move' | 'haul' | 'trade' | 'licence' | 'ship' | 'produce' | 'sell' | 'explore' | 'patrol' | 'contract' | 'hunt' | 'survey' | 'credit' | 'charter';

/** <summary>The tabs of the Paths panel.</summary> */
export type PathsTab = 'ranks' | 'contracts' | 'hunts' | 'survey' | 'trade' | 'designs' | 'charters';

/** <summary>An order given from the map, by confirming a lead or picking a system action, in terms of actions the game already supports.</summary> */
export type LeadOrder =
  | { type: 'mine'; fleetId: string; wingId: string; beltId: string }
  | { type: 'mineAt'; fleetId: string; wingId: string; beltId: string; systemId: string }
  | { type: 'move'; fleetId: string; destinationId: string }
  | { type: 'explore'; fleetId: string; systemId: string }
  | { type: 'haul'; fleetId: string }
  | { type: 'dispatch'; fleetId: string }
  | { type: 'patrol'; fleetId: string; systemId?: string }
  | { type: 'escort'; fleetId: string; targetFleetId: string }
  | { type: 'endCombat'; fleetId: string }
  | { type: 'cancelMove'; fleetId: string }
  | { type: 'toggleRoute'; routeId: string }
  | { type: 'advancePost'; systemId: string }
  | { type: 'sell'; resourceId: string; amount: number; systemId: string }
  | { type: 'buy'; resourceId: string; amount: number; systemId: string }
  | { type: 'autoSell'; resourceId: string; keep: number }
  | { type: 'licence'; id: LicenceId; step: number }
  | { type: 'refine'; oreId: string; amount: number }
  | { type: 'build'; recipeId: string; quantity: number; blueprintId?: string }
  | { type: 'research'; blueprintId: string }
  | { type: 'copyBlueprint'; blueprintId: string; runs: number }
  | { type: 'deploy'; hullId: string }
  | { type: 'joinFleet'; fleetId: string; shipId: string }
  | { type: 'formFleet'; shipId: string; name: string; wing?: { name: string; type: WingType } }
  | { type: 'mergeFleet'; fleetId: string; targetFleetId: string }
  | { type: 'reinforce'; shipId: string; name: string; targetFleetId: string }
  | { type: 'buyList'; items: Array<{ resourceId: string; amount: number }>; systemId: string }
  | { type: 'changeRoute'; routeId: string; change: TradeRouteChange }
  | { type: 'acceptContract'; offerId: string; fleetId: string | null }
  | { type: 'deliverContract'; contractId: string }
  | { type: 'hunt'; fleetId: string; leaderId: string }
  | { type: 'assault'; fleetId: string; holdId: string }
  | { type: 'chart'; fleetId: string; chartKey: string }
  | { type: 'expedition'; fleetId: string; doorId: string; depth: number; supplies: number }
  | { type: 'loan'; amount: number; hours: number }
  | { type: 'addPartner'; corpId: string }
  | { type: 'partnerDeliver'; corpId: string }
  | { type: 'supplyLine'; fleetId: string; recipeId: string }
  | { type: 'claim'; systemId: string }
  | { type: 'openCharter'; regionIndex: number }
  | { type: 'buyPoint'; regionIndex: number }
  | { type: 'openPaths'; tab: PathsTab }
  | {
    type: 'trade';
    fleetId: string;
    fromSystemId: string;
    toSystemId: string;
    resourceId: string;
    amountPerRun: number;
    mode: TradeRouteMode;
    name: string;
  };

/** <summary>How a lead's payoff is measured: marks per hour, ore units per hour, cargo volume moved, marks paid once, or marks kept from pirates on each trade run.</summary> */
export type LeadPayoffUnit = 'isk-hour' | 'ore-hour' | 'cargo' | 'isk' | 'isk-run-saved' | 'find';

/** <summary>One labelled fact on a lead's preview card, for leads that involve no travel, such as "Price · 5K mk".</summary> */
export interface LeadFact {
  label: string;
  value: string;
  /** <summary>What the label means, shown when the player points at it.</summary> */
  about?: string;
}

/** <summary>A suggested next move tied to a place on the map: where, what, why and what it pays.</summary> */
export interface Lead {
  id: string;
  kind: LeadKind;
  systemId: string;
  title: string;
  reason: string;
  fleetId: string;
  fleetName: string;
  path: string[];
  legSecurity: SystemSecurity[];
  travelSeconds: number;
  payoff: { amount: number; unit: LeadPayoffUnit } | null;
  urgent: boolean;
  score: number;
  order: LeadOrder;
  /** <summary>Facts shown on the preview card in place of fleet, route and payoff, for leads carried out at HQ.</summary> */
  facts?: LeadFact[];
  /** <summary>More facts, shown under the fleet and route.</summary> */
  moreFacts?: LeadFact[];
  /** <summary>A short note shown in the list when the lead has no payoff, such as a price.</summary> */
  hint?: string;
  /** <summary>Marks the order spends up front on each run, such as the cargo a trade route buys before it sells.</summary> */
  upfront?: number;
  /** <summary>The line of business the lead belongs to, when its kind alone does not say; 'shared' for leads that serve every focus.</summary> */
  line?: FocusId | 'shared';
  /** <summary>True for a lead that fixes something gone wrong, which comes first whatever the corporation's focus.</summary> */
  problem?: boolean;
  /** <summary>Set on the one lead that comes from another line of business than the corporation's focus.</summary> */
  otherFocus?: FocusId;
}

/** <summary>The most leads shown at once.</summary> */
export const LEAD_LIMIT = 5;

/** <summary>How many jumps away an idle mining fleet looks for a free belt.</summary> */
export const MOVE_SEARCH_JUMPS = 4;

/** <summary>How many jumps away an idle fleet with nothing else to do looks for an uncharted system to chart.</summary> */
export const EXPLORE_SEARCH_JUMPS = 6;

/** <summary>How many jumps away an idle fleet that can fight looks for hostiles it can beat.</summary> */
export const PATROL_SEARCH_JUMPS = 5;

/** <summary>The smallest share of each load pirates must threaten before Next moves suggests guarding a trade route.</summary> */
export const ESCORT_RISK_THRESHOLD = 0.03;

/** <summary>The largest share of a route's pirate losses that may remain with an escort before Next moves stops suggesting it; an escort must cut losses by at least a quarter.</summary> */
export const ESCORT_KEEPS_AT_MOST = 0.75;

/** <summary>The pirate loss share at which a trade suggestion warns about it.</summary> */
export const TRADE_RISK_NOTE_SHARE = 0.02;

/** <summary>The hold fraction at which a haul lead is marked urgent.</summary> */
export const URGENT_HOLD_FRACTION = 0.9;

const TRADE_FLEET_LIMIT = 2;

/** <summary>The most of the bank a suggested trade route's run may spend on cargo; a bigger run is cut down to fit, so a corporation's first route is never out of reach.</summary> */
export const TRADE_SPEND_SHARE = 0.8;

/** <summary>Added to a trade lead's score while the corporation flies no route yet, so its first route ranks above routine factory and market work.</summary> */
export const FIRST_ROUTE_BONUS = 220;

const SECURITY_COST: Record<SystemSecurity, number> = { highsec: 0, lowsec: 1.5, nullsec: 4 };

interface LeadContext {
  state: GameState;
  systems: StarSystem[];
  systemById: ReadonlyMap<string, StarSystem>;
  summaries: FleetSummary[];
  onRoute: Set<string>;
}

function systemName(context: LeadContext, systemId: string): string {
  return context.systemById.get(systemId)?.name ?? systemId;
}

function goodName(resourceId: string): string {
  return RESOURCE_REGISTRY[resourceId]?.name ?? resourceId;
}

function percent(share: number): string {
  return `${Math.max(1, Math.round(share * 100))}%`;
}

function jumpsWord(hops: number): string {
  return hops === 1 ? '1 jump' : `${hops} jumps`;
}

/** <summary>The belts in a system a wing could mine now: free ones, and ones already being mined.</summary> */
export function usableDeposits(state: GameState, system: StarSystem): BeltDeposit[] {
  return system.bodies
    .filter(body => body.beltIds.length > 0)
    .flatMap(body => beltDeposits(state, system.id, body))
    .filter(deposit => deposit.status === 'free' || deposit.status === 'mining');
}

/** <summary>A fleet's planned trip: the systems it passes, the security of each leg, the jump count and the flight time.</summary> */
export interface TravelPlan {
  path: string[];
  legSecurity: SystemSecurity[];
  hops: number;
  travelSeconds: number;
}

/**
 * <summary>Plans a trip for a fleet using its own jump range and warp speed.</summary>
 * <returns>The plan, or null when the fleet cannot reach the destination or is already there.</returns>
 */
export function planTravel(state: GameState, systems: StarSystem[], fleetId: string, fromId: string, toId: string): TravelPlan | null {
  const profile = travelProfile(state, fleetId);
  const route = findRoute(systems, fromId, toId, profile.jumpRangeLY);
  if (!route || route.hops === 0) return null;
  return {
    path: route.path,
    legSecurity: route.legSecurity,
    hops: route.hops,
    travelSeconds: estimatePathSeconds(state, route.path, profile.warpMultiplier, systems),
  };
}

function routeTo(context: LeadContext, fleetId: string, fromId: string, toId: string) {
  return planTravel(context.state, context.systems, fleetId, fromId, toId);
}

function awaitsShips(state: GameState, fleetId: string): boolean {
  return Object.values(state.systems.fleet.fleets).some(other => other.joinFleetId === fleetId);
}

function canSwitch(context: LeadContext, summary: FleetSummary): boolean {
  if (summary.state === 'idle' && isFree(context, summary)) return true;
  const fleet = context.state.systems.fleet.fleets[summary.id];
  if (!fleet || jobBlocker(context.state, summary.id) || fleet.joinFleetId || fleet.chartingKey || awaitsShips(context.state, summary.id)) return false;
  return (fleet.combatOrder?.type === 'patrol' && !fleet.combatOrder.targetGroupId) || (!!fleet.isScanning && !fleet.combatOrder);
}

function isFree(context: LeadContext, summary: FleetSummary): boolean {
  const fleet = context.state.systems.fleet.fleets[summary.id];
  return !!fleet && !fleet.awayUntil && !fleet.chartingKey && !fleet.fleetOrder && !fleet.combatOrder && !fleet.joinFleetId && !awaitsShips(context.state, summary.id) && summary.shipCount > 0 && !context.onRoute.has(summary.id);
}

function mineLeads(context: LeadContext): Lead[] {
  const { state } = context;
  const leads: Lead[] = [];
  for (const summary of context.summaries) {
    if (!isFree(context, summary)) continue;
    const system = context.systemById.get(summary.systemId);
    if (!system) continue;
    const minedOut = (beltId: string | null) => !!beltId && beltRespawnAtIn(state, summary.systemId, beltId) > state.lastUpdatedAt;
    const idleWings = readyMiningWings(state, summary.systemId).filter(wing => wing.fleetId === summary.id && (!wing.currentBeltId || minedOut(wing.currentBeltId)));
    if (idleWings.length === 0) continue;
    const deposits = usableDeposits(state, system);
    for (const wing of idleWings) {
      let best: { deposit: BeltDeposit; rate: number } | null = null;
      for (const deposit of deposits) {
        const rate = wingRateAt(state, wing.fleetId, wing.wingId, deposit.beltId) ?? 0;
        if (rate > 0 && (!best || rate > best.rate)) best = { deposit, rate };
      }
      if (!best) continue;
      const perHour = best.rate * 3600;
      leads.push({
        id: `mine|${wing.fleetId}|${wing.wingId}|${best.deposit.beltId}`,
        kind: 'mine',
        systemId: system.id,
        title: `Mine ${best.deposit.name}`,
        reason: wing.currentBeltId
          ? `${wing.wingName}'s belt is mined out. ${best.deposit.name} is right here in ${system.name}.`
          : `${wing.wingName} is idle in ${system.name}, right next to ${best.deposit.name}.`,
        fleetId: summary.id,
        fleetName: summary.name,
        path: [system.id],
        legSecurity: [],
        travelSeconds: 0,
        payoff: { amount: perHour, unit: 'ore-hour' },
        urgent: false,
        problem: !!wing.currentBeltId,
        score: KIND_WEIGHT.mine + Math.min(99, Math.log10(1 + perHour) * 10),
        order: { type: 'mine', fleetId: wing.fleetId, wingId: wing.wingId, beltId: best.deposit.beltId },
      });
    }
  }
  return leads;
}

function moveLeads(context: LeadContext, fleetsWithMineLead: Set<string>): Lead[] {
  const { state, systems } = context;
  const leads: Lead[] = [];
  for (const summary of context.summaries) {
    const minedOut = summary.stall === 'mined-out';
    if (summary.kind !== 'mining' || (summary.state !== 'idle' && !minedOut) || fleetsWithMineLead.has(summary.id) || !isFree(context, summary)) continue;
    const here = context.systemById.get(summary.systemId);
    if (!here || usableDeposits(state, here).length > 0) continue;
    const profile = travelProfile(state, summary.id);
    const jumps = jumpsFrom(systems, summary.systemId, profile.jumpRangeLY);
    let best: { system: StarSystem; hops: number; deposits: BeltDeposit[]; cost: number } | null = null;
    for (const [systemId, hops] of jumps) {
      if (hops === 0 || hops > MOVE_SEARCH_JUMPS) continue;
      const system = context.systemById.get(systemId);
      if (!system || !system.bodies.some(body => body.beltIds.length > 0)) continue;
      const deposits = usableDeposits(state, system);
      if (deposits.length === 0) continue;
      const richest = Math.max(...deposits.map(deposit => deposit.richness));
      const cost = hops + SECURITY_COST[system.security] - richest;
      if (!best || cost < best.cost) best = { system, hops, deposits, cost };
    }
    if (!best) continue;
    const route = routeTo(context, summary.id, summary.systemId, best.system.id);
    if (!route) continue;
    const names = [...new Set(best.deposits.map(deposit => deposit.name))].slice(0, 2).join(' and ');
    leads.push({
      id: `move|${summary.id}|${best.system.id}`,
      kind: 'move',
      systemId: best.system.id,
      title: `Move to ${best.system.name} to mine`,
      reason: `${summary.name} ${minedOut ? 'has mined out its belt' : 'is idle'} and ${here.name} has no free belt. ${best.system.name}, ${jumpsWord(route.hops)} away, has ${names}.`,
      fleetId: summary.id,
      fleetName: summary.name,
      path: route.path,
      legSecurity: route.legSecurity,
      travelSeconds: route.travelSeconds,
      payoff: null,
      urgent: false,
      problem: minedOut,
      score: KIND_WEIGHT.move + Math.max(0, 50 - route.hops * 10),
      order: { type: 'move', fleetId: summary.id, destinationId: best.system.id },
    });
  }
  return leads;
}

function exploreLeads(context: LeadContext, busyFleets: Set<string>): Lead[] {
  const { state, systems } = context;
  const charted = state.galaxy.visitedSystems ?? {};
  const leads: Lead[] = [];
  for (const summary of context.summaries) {
    if (summary.state !== 'idle' || busyFleets.has(summary.id) || !isFree(context, summary)) continue;
    const profile = travelProfile(state, summary.id);
    let best: { system: StarSystem; cost: number } | null = null;
    for (const [systemId, hops] of jumpsFrom(systems, summary.systemId, profile.jumpRangeLY)) {
      if (hops === 0 || hops > EXPLORE_SEARCH_JUMPS || charted[systemId] || systemId === state.galaxy.currentSystemId) continue;
      const system = context.systemById.get(systemId);
      if (!system) continue;
      const cost = hops + SECURITY_COST[system.security] * 2;
      if (!best || cost < best.cost) best = { system, cost };
    }
    if (!best) continue;
    const route = routeTo(context, summary.id, summary.systemId, best.system.id);
    if (!route) continue;
    leads.push({
      id: `explore|${summary.id}|${best.system.id}`,
      kind: 'explore',
      systemId: best.system.id,
      title: `Chart ${best.system.name}`,
      reason: `${summary.name} has nothing to do. ${best.system.name} is uncharted, ${jumpsWord(route.hops)} away. Flying there charts it, adding its belts and market to your map.`,
      fleetId: summary.id,
      fleetName: summary.name,
      path: route.path,
      legSecurity: route.legSecurity,
      travelSeconds: route.travelSeconds,
      payoff: null,
      urgent: false,
      score: KIND_WEIGHT.explore + Math.max(0, 30 - route.hops * 5),
      order: { type: 'move', fleetId: summary.id, destinationId: best.system.id },
    });
  }
  return leads;
}

/** <summary>What a scan costs, how long it takes and what it finds on average, as preview facts.</summary> */
export function scanFacts(state: GameState, odds: ScanOdds): LeadFact[] {
  const held = DATACORE_IDS.reduce((sum, id) => sum + (state.resources[id] ?? 0), 0);
  return [
    { label: 'Cost', value: 'Free' },
    { label: 'Scan time', value: `about ${Math.max(1, Math.round(odds.seconds / 60))}m a signal`, about: 'Signals in one system are scanned at the same time. More ships, sensors and scanning skills make it faster.' },
    { label: 'Chance of a find', value: `${Math.round(odds.chance * 100)}%`, about: 'The chance that the system holds at least one site this fleet can work: ore pockets, archives and ruins with their licences, and hideouts it can beat.' },
    { label: 'Average research cores', value: odds.datacores.toFixed(1), about: `Research cores are spent on blueprint research, which leads to Advanced ships and parts. You can also sell them. You have ${Math.floor(held).toLocaleString()}.` },
  ];
}

function scanLeads(context: LeadContext, busyFleets: Set<string>): Lead[] {
  const { state, systems } = context;
  if (!state.unlocks['system-exploration']) return [];
  const nowMs = state.lastUpdatedAt;
  const charted = state.galaxy.visitedSystems ?? {};
  const claimed = new Map(Object.values(state.systems.fleet.fleets).filter(fleet => fleet.isScanning).map(fleet => [fleet.fleetOrder?.destinationSystemId ?? fleet.currentSystemId, fleet.id]));
  const leads: Lead[] = [];
  for (const summary of context.summaries) {
    if (busyFleets.has(summary.id) || !isFree(context, summary)) continue;
    const fleet = state.systems.fleet.fleets[summary.id];
    if (!fleet) continue;
    const workedOut = summary.state === 'exploring' && systemWorkedOut(state, fleet, nowMs);
    if (summary.state !== 'idle' && !workedOut) continue;
    if (workedOut && nextSurveyStop(state, systems, fleet, nowMs)) continue;
    const profile = travelProfile(state, summary.id);
    let best: { system: StarSystem; hops: number; forecast: SiteForecast; value: number } | null = null;
    for (const [systemId, hops] of jumpsFrom(systems, summary.systemId, profile.jumpRangeLY)) {
      if (hops > EXPLORE_SEARCH_JUMPS || rolledThisCycle(state, systemId, nowMs) || (claimed.get(systemId) ?? summary.id) !== summary.id) continue;
      const system = context.systemById.get(systemId);
      if (!system) continue;
      const forecast = forecastSites(state, fleet, system.security, system.id);
      if (forecast.workable <= 0) continue;
      const value = (forecast.datacores + forecast.workable * 0.5 + (charted[systemId] ? 0 : 1)) / (1 + hops);
      if (!best || value > best.value) best = { system, hops, forecast, value };
    }
    if (!best) continue;
    const route = best.hops === 0 ? null : routeTo(context, summary.id, summary.systemId, best.system.id);
    if (best.hops > 0 && !route) continue;
    claimed.set(best.system.id, summary.id);
    const odds = scanOdds(state, fleet, best.system);
    leads.push({
      id: `scan|${summary.id}|${best.system.id}`,
      kind: 'explore',
      systemId: best.system.id,
      title: best.hops === 0 ? `Scan ${best.system.name}` : `Explore ${best.system.name}`,
      reason: '',
      moreFacts: scanFacts(state, odds),
      fleetId: summary.id,
      fleetName: summary.name,
      path: route?.path ?? [summary.systemId],
      legSecurity: route?.legSecurity ?? [],
      travelSeconds: route?.travelSeconds ?? 0,
      payoff: { amount: odds.worth, unit: 'find' },
      urgent: false,
      score: KIND_WEIGHT.explore + 20 + Math.min(40, best.value * 10),
      order: { type: 'explore', fleetId: summary.id, systemId: best.system.id },
    });
  }
  return leads;
}

function siteClearLeads(context: LeadContext, busyFleets: Set<string>): Lead[] {
  const { state, systems } = context;
  if (!state.unlocks['system-exploration']) return [];
  const sites = Object.entries(state.galaxy.anomalies ?? {}).flatMap(([systemId, anomalies]) =>
    anomalies.filter(anomaly => anomaly.type === 'combat-site' && anomaly.revealed && !anomaly.depleted && !isSiteWaiting(state, anomaly, state.lastUpdatedAt)).map(anomaly => ({ systemId, anomaly })));
  if (sites.length === 0) return [];
  const taken = new Set<string>();
  const leads: Lead[] = [];
  for (const summary of context.summaries) {
    if (summary.state !== 'idle' || busyFleets.has(summary.id) || !isFree(context, summary)) continue;
    const rating = computeFleetCombatRating(state, summary.id);
    if (rating <= 0) continue;
    const reach = new Map(jumpsFrom(systems, summary.systemId, travelProfile(state, summary.id).jumpRangeLY));
    let best: { systemId: string; name: string; hops: number; bounty: number; guardian: string } | null = null;
    for (const { systemId, anomaly } of sites) {
      const hops = reach.get(systemId);
      if (hops === undefined || hops > PATROL_SEARCH_JUMPS || taken.has(anomaly.id)) continue;
      const system = context.systemById.get(systemId);
      if (!system) continue;
      const guardian = siteGuardian(anomaly, system.security, state);
      if (avoidsGuards(state) || guardian.strength * siteMargin(state) > rating) continue;
      if (!best || guardian.bounty / (1 + hops) > best.bounty / (1 + best.hops)) best = { systemId, name: anomaly.name, hops, bounty: guardian.bounty, guardian: guardian.name };
    }
    if (!best) continue;
    const route = best.hops === 0 ? null : routeTo(context, summary.id, summary.systemId, best.systemId);
    if (best.hops > 0 && !route) continue;
    const site = sites.find(candidate => candidate.systemId === best!.systemId && candidate.anomaly.name === best!.name);
    if (site) taken.add(site.anomaly.id);
    const systemName = context.systemById.get(best.systemId)?.name ?? best.systemId;
    leads.push({
      id: `clear|${summary.id}|${best.systemId}`,
      kind: 'patrol',
      systemId: best.systemId,
      title: `Clear ${best.name}`,
      reason: `${best.guardian} hold a hideout in ${systemName}${best.hops === 0 ? '' : `, ${jumpsWord(best.hops)} away`}. ${summary.name} beats them, and clearing it pays the bounty and research cores.`,
      fleetId: summary.id,
      fleetName: summary.name,
      path: route?.path ?? [summary.systemId],
      legSecurity: route?.legSecurity ?? [],
      travelSeconds: route?.travelSeconds ?? 0,
      payoff: { amount: best.bounty, unit: 'isk' },
      urgent: false,
      score: KIND_WEIGHT.patrol + 5 + Math.min(30, best.bounty / 10_000),
      order: { type: 'explore', fleetId: summary.id, systemId: best.systemId },
    });
  }
  return leads;
}

function patrolLeads(context: LeadContext, busyFleets: Set<string>): Lead[] {
  const { state, systems } = context;
  const taken = new Set(Object.values(state.systems.fleet.fleets).filter(fleet => fleet.combatOrder?.type === 'patrol').map(fleet => fleet.fleetOrder?.destinationSystemId ?? fleet.currentSystemId));
  const leads: Lead[] = [];
  for (const summary of context.summaries) {
    if (summary.state !== 'idle' || busyFleets.has(summary.id) || !isFree(context, summary)) continue;
    const fleet = state.systems.fleet.fleets[summary.id];
    if (!fleet || !holds(state, 'patrol')) continue;
    const rating = computeFleetCombatRating(state, summary.id);
    if (rating <= 0) continue;
    const best = bestPatrolStop(state, systems, fleet, summary.systemId, PATROL_SEARCH_JUMPS, state.lastUpdatedAt, taken);
    if (!best) continue;
    taken.add(best.system.id);
    const route = best.hops === 0 ? null : routeTo(context, summary.id, summary.systemId, best.system.id);
    if (best.hops > 0 && !route) continue;
    const where = route ? `in ${best.system.name}, ${jumpsWord(route.hops)} away` : `here in ${best.system.name}`;
    leads.push({
      id: `patrol|${summary.id}|${best.system.id}`,
      kind: 'patrol',
      systemId: best.system.id,
      title: `Patrol ${best.system.name}`,
      reason: `${summary.name} (rating ${Math.round(rating)}) can take on the ${best.target.name} (strength ${best.target.strength}) ${where}. After each fight it regroups for ${Math.round(regroupSeconds(state, fleet) / 60)}m, then moves on by itself to pirates it can beat within ${patrolReach(state)} jumps. A lost fight means hull damage, never lost ships.`,
      fleetId: summary.id,
      fleetName: summary.name,
      path: route?.path ?? [best.system.id],
      legSecurity: route?.legSecurity ?? [],
      travelSeconds: route?.travelSeconds ?? 0,
      payoff: { amount: patrolBounty(state, fleet, best.target, rating), unit: 'isk' },
      urgent: false,
      score: KIND_WEIGHT.patrol + Math.max(0, 40 - best.hops * 8),
      order: { type: 'patrol', fleetId: summary.id, systemId: best.system.id },
    });
  }
  return leads;
}

function escortLeads(context: LeadContext, busyFleets: Set<string>): Lead[] {
  const { state } = context;
  const leads: Lead[] = [];
  const fleets = state.systems.fleet.fleets;
  const candidates = context.summaries.filter(summary => summary.state === 'idle' && !busyFleets.has(summary.id) && isFree(context, summary));
  const used = new Set<string>();
  for (const route of state.systems.fleet.tradeRoutes ?? []) {
    const tradeFleet = fleets[route.fleetId];
    if (!route.enabled || !tradeFleet || Object.values(fleets).some(fleet => fleet.joinFleetId === route.fleetId)) continue;
    const path = planTravel(state, context.systems, route.fleetId, route.fromSystemId, route.toSystemId)?.path;
    if (!path) continue;
    const security = fleetSecurityRating(state, route.fleetId);
    const risk = pathPirateRisk(state, path, security);
    if (risk.lossShare < ESCORT_RISK_THRESHOLD) continue;
    const load = forecastRouteRun(state, route)?.cost ?? route.buyCostForTransit;
    if (load <= 0) continue;
    let best: { summary: FleetSummary; rating: number; guarded: number } | null = null;
    for (const summary of candidates) {
      if (used.has(summary.id) || summary.id === route.fleetId) continue;
      const rating = computeFleetCombatRating(state, summary.id);
      if (rating <= 0) continue;
      const guarded = pathPirateRisk(state, path, security + rating).lossShare;
      if (guarded > risk.lossShare * ESCORT_KEEPS_AT_MOST) continue;
      if (!best || guarded < best.guarded || (guarded === best.guarded && rating < best.rating)) best = { summary, rating, guarded };
    }
    if (!best) continue;
    const trip = best.summary.systemId === route.fromSystemId ? null : routeTo(context, best.summary.id, best.summary.systemId, route.fromSystemId);
    if (best.summary.systemId !== route.fromSystemId && !trip) continue;
    used.add(best.summary.id);
    busyFleets.add(best.summary.id);
    const names = risk.systems.slice(0, 3).map(entry => systemName(context, entry.systemId)).join(', ');
    const recent = route.lastAmbush && !route.lastAmbush.victory
      ? ` Pirates took ${route.lastAmbush.unitsLost.toLocaleString()} ${goodName(route.resourceId)} in ${systemName(context, route.lastAmbush.systemId)} on a recent run.`
      : '';
    const saved = load * (risk.lossShare - best.guarded);
    leads.push({
      line: 'shared',
      id: `escort|${best.summary.id}|${route.fleetId}`,
      kind: 'patrol',
      systemId: route.fromSystemId,
      title: `Guard ${tradeFleet.name}`,
      reason: `${route.name} crosses pirate space (${names}). ${security > 0 ? 'Its security wing is outmatched, and ambushes' : 'Unguarded, ambushes'} take about ${percent(risk.lossShare)} of each load, around ${formatCredits(Math.round(load * risk.lossShare))} a run.${recent} ${best.summary.name} (rating ${Math.round(best.rating)}) can join it as a security wing at ${systemName(context, route.fromSystemId)}, cutting losses to about ${percent(best.guarded)}.`,
      fleetId: best.summary.id,
      fleetName: best.summary.name,
      path: trip?.path ?? [route.fromSystemId],
      legSecurity: trip?.legSecurity ?? [],
      travelSeconds: trip?.travelSeconds ?? 0,
      payoff: { amount: Math.round(saved), unit: 'isk-run-saved' },
      urgent: !!route.lastAmbush && !route.lastAmbush.victory,
      score: KIND_WEIGHT.patrol + 30 + (route.lastAmbush && !route.lastAmbush.victory ? 40 : 0),
      order: { type: 'escort', fleetId: best.summary.id, targetFleetId: route.fleetId },
    });
  }
  return leads;
}

function minedOreUnitValue(state: GameState, shipBelts: string[]): number {
  const rates: Record<string, number> = {};
  for (const beltId of shipBelts) {
    for (const output of ORE_BELTS[beltId]?.outputs ?? []) rates[output.resourceId] = (rates[output.resourceId] ?? 0) + output.baseRate;
  }
  const total = Object.values(rates).reduce((sum, rate) => sum + rate, 0);
  return total > 0 ? cargoValue(state, rates) / total : 0;
}

function miningGuardLeads(context: LeadContext, busyFleets: Set<string>): Lead[] {
  const { state } = context;
  const leads: Lead[] = [];
  const fleets = state.systems.fleet.fleets;
  const candidates = context.summaries.filter(summary => summary.state === 'idle' && !busyFleets.has(summary.id) && isFree(context, summary));
  for (const fleet of Object.values(fleets)) {
    if (Object.values(fleets).some(other => other.joinFleetId === fleet.id)) continue;
    const risk = miningPirateRisk(state, fleet.id);
    if (!risk || risk.lossShare < ESCORT_RISK_THRESHOLD) continue;
    const miners = miningShipsAtWork(state, fleet);
    const unitValue = minedOreUnitValue(state, miners.map(ship => ship.assignedBeltId ?? '').filter(Boolean));
    const heldValue = getFleetStorageCapacity(fleet, state.systems.fleet.ships, state.systems.fleet.pilots, state.modifiers) * 0.5 * unitValue;
    if (heldValue <= 0) continue;
    let best: { summary: FleetSummary; rating: number; guarded: number; gain: number; bounty: number } | null = null;
    for (const summary of candidates) {
      if (busyFleets.has(summary.id) || summary.id === fleet.id) continue;
      const rating = computeFleetCombatRating(state, summary.id);
      if (rating <= 0) continue;
      const withGuard = miningPirateRisk(state, fleet.id, rating);
      if (!withGuard || withGuard.lossShare > risk.lossShare * ESCORT_KEEPS_AT_MOST) continue;
      const bounty = withGuard.bountyPerInterval - risk.bountyPerInterval;
      const gain = heldValue * (risk.lossShare - withGuard.lossShare) + bounty;
      if (!best || gain > best.gain) best = { summary, rating, guarded: withGuard.lossShare, gain, bounty };
    }
    if (!best) continue;
    const trip = best.summary.systemId === risk.systemId ? null : routeTo(context, best.summary.id, best.summary.systemId, risk.systemId);
    if (best.summary.systemId !== risk.systemId && !trip) continue;
    busyFleets.add(best.summary.id);
    const recentLoss = fleet.lastRaid && !fleet.lastRaid.victory && fleet.lastRaid.unitsLost > 0;
    const recent = recentLoss && fleet.lastRaid
      ? ` Pirates took ore worth ${formatCredits(Math.round(fleet.lastRaid.valueLost))} from it recently.`
      : '';
    const lossPerHour = heldValue * risk.lossShare;
    leads.push({
      line: 'shared',
      id: `guard-mine|${best.summary.id}|${fleet.id}`,
      kind: 'patrol',
      systemId: risk.systemId,
      title: `Guard ${fleet.name}`,
      reason: `${fleet.name} mines in ${systemName(context, risk.systemId)}, where ${risk.groups === 1 ? 'a pirate group raids' : `${risk.groups} pirate groups raid`} about ${percent(risk.chance)} of hours. ${risk.losingGroups < risk.groups ? 'Its security wing is outmatched by some, and each' : 'Unguarded, each'} raid takes a quarter of the ore in its hold, around ${formatCredits(Math.round(lossPerHour))} an hour.${recent} ${best.summary.name} (rating ${Math.round(best.rating)}) can join it as a security wing and drive raiders off${best.bounty > 0 ? `, earning about ${formatCredits(Math.round(best.bounty))} an hour in bounties` : ''}.`,
      fleetId: best.summary.id,
      fleetName: best.summary.name,
      path: trip?.path ?? [risk.systemId],
      legSecurity: trip?.legSecurity ?? [],
      travelSeconds: trip?.travelSeconds ?? 0,
      payoff: { amount: Math.round(best.gain), unit: 'isk-hour' },
      urgent: !!recentLoss,
      score: KIND_WEIGHT.patrol + 25 + (recentLoss ? 40 : 0),
      order: { type: 'escort', fleetId: best.summary.id, targetFleetId: fleet.id },
    });
  }
  return leads;
}

function haulLeads(context: LeadContext): Lead[] {
  const { state } = context;
  const hqSystemId = state.systems.factions.homeStationSystemId;
  if (!hqSystemId) return [];
  const leads: Lead[] = [];
  for (const summary of context.summaries) {
    if (summary.holdFraction === null || summary.holdFraction < HAUL_PROMPT_FRACTION || context.onRoute.has(summary.id)) continue;
    const dispatch = canDispatchHaulers(state, summary.id);
    if (!dispatch && !canHaulFleetToHq(state, summary.id)) continue;
    const route = routeTo(context, summary.id, summary.systemId, hqSystemId);
    if (!route) continue;
    const percent = Math.round(summary.holdFraction * 100);
    const urgent = summary.holdFraction >= URGENT_HOLD_FRACTION;
    leads.push({
      id: `haul|${summary.id}`,
      kind: 'haul',
      systemId: summary.systemId,
      title: dispatch ? `Send ${summary.name}'s haulers to HQ` : `Haul ${summary.name}'s ore to HQ`,
      reason: summary.holdFraction >= 1
        ? `The hold is full, so mining has stopped until the ore is hauled.`
        : `The hold is ${percent}% full.${dispatch ? ' The haulers carry it home while the miners keep working.' : ''}`,
      fleetId: summary.id,
      fleetName: summary.name,
      path: route.path,
      legSecurity: route.legSecurity,
      travelSeconds: route.travelSeconds,
      payoff: { amount: summary.holdUsed, unit: 'cargo' },
      urgent,
      problem: true,
      score: KIND_WEIGHT.haul + (urgent ? 100 : 0) + percent / 10,
      order: dispatch ? { type: 'dispatch', fleetId: summary.id } : { type: 'haul', fleetId: summary.id },
    });
  }
  return leads;
}

interface TradeCandidate {
  run: TradeOpportunity;
  mode: TradeRouteMode;
  iskPerHour: number;
  amount: number;
  pirateLoss?: number;
}

function tradeLeads(context: LeadContext, busyFleets: ReadonlySet<string> = new Set()): Lead[] {
  const { state, systems } = context;
  const routes = state.systems.fleet.tradeRoutes ?? [];
  if (routes.length >= routeSlots(state)) return [];
  const hqSystemId = state.systems.factions.homeStationSystemId;
  const fleets = context.summaries
    .filter(summary => summary.state === 'idle' && !busyFleets.has(summary.id) && isFree(context, summary))
    .slice(0, TRADE_FLEET_LIMIT);
  const leads: Lead[] = [];
  for (const summary of fleets) {
    const from = summary.systemId;
    const candidates: TradeCandidate[] = tradeOpportunities(state, from, summary.id, systems, 1)
      .map(run => ({ run, mode: 'trade' as const, iskPerHour: run.iskPerHour, amount: run.amount }));
    if (from === hqSystemId) {
      for (const run of exportOpportunities(state, summary.id, systems, 1)) candidates.push({ run, mode: 'export', iskPerHour: run.iskPerHour, amount: run.amount });
    } else {
      for (const run of importOpportunities(state, from, summary.id, systems, 1)) {
        if (run.importRun) candidates.push({ run, mode: 'import', iskPerHour: run.importRun.iskPerHour, amount: run.importRun.amount });
      }
    }
    const credits = state.resources.credits ?? 0;
    for (const { run } of bestRunsNearby(state, from, summary.id, systems, credits * TRADE_SPEND_SHARE)) {
      if (run.fromSystemId !== from) candidates.push({ run, mode: 'trade', iskPerHour: run.iskPerHour, amount: run.amount });
    }
    const guard = fleetSecurityRating(state, summary.id);
    const best = candidates
      .map(candidate => {
        if (candidate.mode === 'export' || candidate.run.buyPrice <= 0) return candidate;
        const affordable = Math.floor(credits * TRADE_SPEND_SHARE / candidate.run.buyPrice);
        if (affordable >= candidate.amount) return candidate;
        return { ...candidate, amount: affordable, iskPerHour: candidate.amount > 0 ? candidate.iskPerHour * affordable / candidate.amount : 0 };
      })
      .map(candidate => {
        const pirateLoss = pathPirateRisk(state, candidate.run.path, guard).lossShare;
        if (pirateLoss <= 0 || candidate.run.roundTripSeconds <= 0) return candidate;
        const lossPerHour = candidate.run.buyPrice * candidate.amount * costOfLoss(state, pirateLoss) * 3600 / candidate.run.roundTripSeconds;
        return { ...candidate, pirateLoss, iskPerHour: candidate.iskPerHour - lossPerHour };
      })
      .filter(candidate => candidate.iskPerHour > 0 && candidate.amount > 0)
      .sort((a, b) => b.iskPerHour - a.iskPerHour)[0];
    if (!best) continue;
    const { run, mode } = best;
    const upfront = mode === 'export' ? 0 : run.buyPrice * best.amount;
    const good = goodName(run.resourceId);
    const fromName = systemName(context, run.fromSystemId);
    const toName = systemName(context, run.toSystemId);
    const away = jumpsWord(run.hops);
    const reason = mode === 'export'
      ? `${summary.name} is idle at HQ. The ${good} you hold sells for more in ${toName}, ${away} away.`
      : mode === 'import'
        ? `Your factory needs ${good}, and ${fromName} sells it for less than HQ. ${summary.name} is idle here.`
        : `${summary.name} is idle. ${fromName} sells ${good} cheaply and ${toName}, ${away} away, pays more.`;
    const riskNote = (best.pirateLoss ?? 0) >= TRADE_RISK_NOTE_SHARE
      ? ` It crosses pirate space: ${guard > 0 ? 'even guarded' : 'unguarded'}, ambushes would take about ${percent(best.pirateLoss ?? 0)} of each load, already counted in the rate.`
      : '';
    const startNote = run.fromSystemId === from ? '' : ` It flies to ${fromName} first.`;
    const spendNote = upfront > credits * 0.4 ? ` Each run spends ${formatCredits(Math.round(upfront))} on cargo, and the marks come back when it sells.` : '';
    const security = findRoute(systems, run.fromSystemId, run.toSystemId, travelProfile(state, summary.id).jumpRangeLY);
    leads.push({
      id: `trade|${summary.id}|${mode}|${run.resourceId}|${run.toSystemId}`,
      kind: 'trade',
      systemId: run.toSystemId,
      title: mode === 'import' ? `Bring ${good} home from ${fromName}` : `Trade ${good} to ${toName}`,
      reason: reason + startNote + riskNote + spendNote,
      fleetId: summary.id,
      fleetName: summary.name,
      upfront,
      path: run.path,
      legSecurity: security?.legSecurity ?? [],
      travelSeconds: run.roundTripSeconds / 2,
      payoff: { amount: best.iskPerHour, unit: 'isk-hour' },
      urgent: false,
      score: KIND_WEIGHT.trade + Math.min(99, Math.log10(1 + best.iskPerHour) * 10) + (routes.length === 0 ? FIRST_ROUTE_BONUS : 0),
      order: {
        type: 'trade',
        fleetId: summary.id,
        fromSystemId: run.fromSystemId,
        toSystemId: run.toSystemId,
        resourceId: run.resourceId,
        amountPerRun: best.amount,
        mode,
        name: mode === 'import' ? `${good} home from ${fromName}` : `${good} to ${toName}`,
      },
    });
  }
  return leads;
}

function routeHealthLeads(context: LeadContext): Lead[] {
  const { state } = context;
  const leads: Lead[] = [];
  for (const route of state.systems.fleet.tradeRoutes ?? []) {
    const fleetName = state.systems.fleet.fleets[route.fleetId]?.name ?? '';
    const base = { kind: 'trade' as const, systemId: route.toSystemId, fleetId: route.fleetId, fleetName, path: [], legSecurity: [], travelSeconds: 0, payoff: null, problem: true, order: { type: 'toggleRoute' as const, routeId: route.id } };
    if (route.enabled && route.autoPause === false && route.health === 'losing') {
      leads.push({ ...base, id: `route-pause|${route.id}`, title: `Pause ${route.name}`, reason: `${routeLossCause(state, route)} Each run now loses money.`, urgent: true, score: KIND_WEIGHT.haul + 150 });
      continue;
    }
    if (route.pausedForLoss && route.healthySince != null && forecastRouteRun(state, route)?.health === 'healthy') {
      const minutes = Math.max(1, Math.ceil((route.healthySince + routeResumeMs(state) - state.lastUpdatedAt) / 60_000));
      leads.push({ ...base, id: `route-resume|${route.id}`, title: `Resume ${route.name}`, reason: `Its margin has recovered. It would restart by itself in about ${minutes} min.`, urgent: false, score: KIND_WEIGHT.trade + 50 });
    }
  }
  return leads;
}

function postRepairLeads(context: LeadContext): Lead[] {
  const { state } = context;
  return Object.values(state.systems.factions.outposts ?? {})
    .filter(post => !!post.damagedAt)
    .map(post => {
      const plan = planPost(state, post.systemId);
      return {
        id: `post-repair|${post.systemId}`,
        kind: 'trade' as const,
        systemId: post.systemId,
        title: `Repair ${post.name}`,
        reason: plan.blockers.length > 0 ? `Raiders damaged it. Repair costs ${Math.round(plan.cost.credits ?? 0).toLocaleString()} mk, more than you have.` : `Raiders damaged it, so it gives nothing until repaired. Repair costs ${Math.round(plan.cost.credits ?? 0).toLocaleString()} mk.`,
        fleetId: '',
        fleetName: '',
        path: [],
        legSecurity: [],
        travelSeconds: 0,
        payoff: null,
        urgent: plan.blockers.length === 0,
        problem: true,
        score: KIND_WEIGHT.haul + 120,
        order: { type: 'advancePost' as const, systemId: post.systemId },
      };
    });
}

const LINE_BY_KIND: Record<LeadKind, FocusId | 'shared'> = {
  haul: 'shared',
  mine: 'industrialist',
  move: 'industrialist',
  produce: 'industrialist',
  licence: 'shared',
  ship: 'shared',
  sell: 'shared',
  patrol: 'mercenary',
  explore: 'explorer',
  trade: 'trader',
  contract: 'shared',
  hunt: 'mercenary',
  survey: 'explorer',
  credit: 'trader',
  charter: 'shared',
};

const MAIN_KIND: Record<FocusId, LeadKind> = { mercenary: 'patrol', explorer: 'explore', trader: 'trade', industrialist: 'produce' };

const PATH_KINDS: ReadonlySet<LeadKind> = new Set<LeadKind>(['contract', 'hunt', 'survey', 'credit']);

/** <summary>Added to the score of a focus's main work and of region charters, so they rank above training and buying.</summary> */
export const MAIN_WORK_BONUS = 250;

type ClaimStep = 'mine' | 'fight' | 'scan' | 'trade' | 'chart';

const CLAIM_ORDER: Record<FocusId, readonly ClaimStep[]> = {
  mercenary: ['fight', 'mine', 'scan', 'trade', 'chart'],
  explorer: ['scan', 'chart', 'mine', 'fight', 'trade'],
  trader: ['trade', 'mine', 'fight', 'scan', 'chart'],
  industrialist: ['mine', 'trade', 'fight', 'scan', 'chart'],
};

function lineOf(lead: Lead): FocusId | 'shared' {
  return lead.line ?? LINE_BY_KIND[lead.kind];
}

function claimOrder(focuses: readonly FocusId[]): ClaimStep[] {
  return [...new Set([...focuses.map(focus => CLAIM_ORDER[focus][0]), ...focuses.flatMap(focus => CLAIM_ORDER[focus])])];
}

function fleetLeadsFor(context: LeadContext, focuses: readonly FocusId[], sent: ReadonlySet<string>): Lead[] {
  const claimed = new Set<string>(sent);
  const claim = (leads: Lead[]): Lead[] => {
    const free = leads.filter(lead => !claimed.has(lead.fleetId));
    free.forEach(lead => claimed.add(lead.fleetId));
    return free;
  };
  const steps: Record<ClaimStep, () => Lead[]> = {
    mine: () => {
      const mine = claim(mineLeads(context));
      return [...mine, ...claim(moveLeads(context, new Set(mine.map(lead => lead.fleetId))))];
    },
    fight: () => [...claim(siteClearLeads(context, claimed)), ...claim(patrolLeads(context, claimed))],
    scan: () => claim(scanLeads(context, claimed)),
    trade: () => claim(tradeLeads(context, claimed)),
    chart: () => claim(exploreLeads(context, claimed)),
  };
  const haul = claim(haulLeads(context));
  const guard = [...escortLeads(context, claimed), ...miningGuardLeads(context, claimed)];
  return [...haul, ...guard, ...claimOrder(focuses).flatMap(step => steps[step]())];
}

function bestOfEach(leads: readonly Lead[], focuses: readonly FocusId[]): Lead[] {
  if (focuses.length < 2) return [...leads];
  const first = focuses.map(focus => leads.find(lead => lineOf(lead) === focus)).filter((lead): lead is Lead => !!lead);
  return [...first, ...leads.filter(lead => !first.includes(lead))];
}

function selectFocusLeads(context: LeadContext, focuses: readonly FocusId[], dismissed: ReadonlySet<string>, limit: number, only?: FocusId): Lead[] {
  const { state, systems } = context;
  const byScore = (a: Lead, b: Lead) => b.score - a.score;
  const wanted = (lead: Lead) => !dismissed.has(lead.id) && (lineOf(lead) === 'shared' || focuses.some(focus => lineOf(lead) === focus));
  const jobs = pathLeads(state, systems, context.summaries.filter(summary => canSwitch(context, summary)).sort((a, b) => Number(b.state === 'idle') - Number(a.state === 'idle')));
  const chosen: Lead[] = [];
  for (const lead of jobs.filter(wanted).sort(byScore)) if (!lead.fleetId || !chosen.some(entry => entry.fleetId === lead.fleetId)) chosen.push(lead);
  const all = [...chosen, ...postRepairLeads(context), ...routeHealthLeads(context), ...fleetLeadsFor(context, focuses, new Set(chosen.map(lead => lead.fleetId))), ...growthLeads(state), ...focusGrowthLeads(state, focuses, systems)]
    .filter(lead => !dismissed.has(lead.id));
  const problems = all.filter(lead => lead.problem || lead.urgent).sort(byScore);
  const rest = all.filter(lead => !lead.problem && !lead.urgent);
  if (only) return bestOfEach([...problems, ...rest].filter(lead => lineOf(lead) === only || lead.problem), [only]).sort(byScore).slice(0, limit);
  const isOwn = (lead: Lead) => focuses.some(focus => lineOf(lead) === focus) || lineOf(lead) === 'shared';
  const own = bestOfEach(rest
    .filter(isOwn)
    .map(lead => lead.kind === 'charter' || lead.line !== 'shared' && focuses.some(focus => lead.kind === MAIN_KIND[focus] || (PATH_KINDS.has(lead.kind) && lineOf(lead) === focus)) ? { ...lead, score: lead.score + MAIN_WORK_BONUS } : lead)
    .sort(byScore), focuses);
  const ownIds = new Set(own.map(lead => lead.id));
  const other = focuses.length === FOCUS_IDS.length ? undefined : rest.filter(lead => !isOwn(lead)).sort(byScore)[0]
    ?? otherLineLicenceLeads(state, focuses).find(lead => !dismissed.has(lead.id) && !ownIds.has(lead.id));
  const otherFocus = other ? lineOf(other) : 'shared';
  const listed = [...problems, ...own].slice(0, other ? limit - 1 : limit);
  return other && otherFocus !== 'shared' ? [...listed, { ...other, otherFocus }] : listed;
}

/**
 * <summary>The systems a lead is about, to point out on the map: both ends of a trade route, the place a fleet is sent to, or HQ for work done there. Buying a licence happens nowhere in particular, so it has none.</summary>
 * <param name="lead">The lead.</param>
 * <param name="routes">The corporation's trade routes, to find both ends of a route the lead changes.</param>
 */
export function leadSystemIds(lead: Lead, routes: readonly TradeRoute[] = []): string[] {
  const { order } = lead;
  if (order.type === 'licence') return [];
  if (order.type === 'trade') return [...new Set([order.fromSystemId, order.toSystemId])];
  if (order.type === 'changeRoute' || order.type === 'toggleRoute') {
    const route = routes.find(candidate => candidate.id === order.routeId);
    const to = order.type === 'changeRoute' ? order.change.toSystemId : route?.toSystemId ?? lead.systemId;
    const from = order.type === 'changeRoute' ? order.change.fromSystemId ?? route?.fromSystemId : route?.fromSystemId;
    return [...new Set(route && from ? [from, to] : [to])];
  }
  return [lead.systemId];
}

/**
 * <summary>Suggested next moves for the player, worked out from what the game already calculates: raided posts to repair, idle mining wings and free belts, holds ready to haul, idle mining fleets with no belt nearby, trade routes to pause because they lose money or to resume because their margin recovered, with a free route slot the best run for an idle fleet, an uncharted system for an idle fleet with nothing else to do, and the HQ leads from growthLeads: a licence to buy, the next step toward a first Hauler, a sale worth making and jobs for an idle refinery or factory. Only unlocked actions are suggested. A corporation with focuses sees problems first, then the best next step of each line of business it follows, then one marked suggestion from another line.</summary>
 * <param name="systems">Every system in the galaxy.</param>
 * <param name="dismissed">Lead ids the player has set aside; they are left out.</param>
 * <param name="limit">The most leads to return.</param>
 * <param name="only">Shows one line of business alone, whether or not the corporation follows it.</param>
 * <returns>Leads, most pressing first.</returns>
 */
export function selectLeads(state: GameState, systems: StarSystem[], dismissed: ReadonlySet<string> = new Set(), limit = LEAD_LIMIT, only?: FocusId): Lead[] {
  const context: LeadContext = {
    state,
    systems,
    systemById: systemsById(systems),
    summaries: selectFleetSummaries(state),
    onRoute: new Set((state.systems.fleet.tradeRoutes ?? []).map(route => route.fleetId)),
  };
  const focuses = corpFocuses(state.corp);
  if (only || focuses.length > 0) return selectFocusLeads(context, only ? [only] : focuses, dismissed, limit, only);
  const mine = mineLeads(context);
  const fleetsWithMineLead = new Set(mine.map(lead => lead.fleetId));
  const haul = haulLeads(context);
  const move = moveLeads(context, fleetsWithMineLead);
  const trade = tradeLeads(context);
  const busyFleets = new Set([...mine, ...haul, ...move, ...trade].map(lead => lead.fleetId));
  const escort = [...escortLeads(context, busyFleets), ...miningGuardLeads(context, busyFleets)];
  const clear = siteClearLeads(context, busyFleets);
  clear.forEach(lead => busyFleets.add(lead.fleetId));
  const patrol = patrolLeads(context, busyFleets);
  const reconFleets = new Set(Object.values(state.systems.fleet.fleets).filter(fleet => (fleet.wings ?? []).some(wing => wing.type === 'recon' && wing.shipIds.length > 0)).map(fleet => fleet.id));
  const scanBusy = new Set([...mine, ...haul, ...move].map(lead => lead.fleetId));
  trade.forEach(lead => { if (!reconFleets.has(lead.fleetId)) scanBusy.add(lead.fleetId); });
  const scan = scanLeads(context, scanBusy);
  const scanFleets = new Set(scan.map(lead => lead.fleetId));
  patrol.forEach(lead => busyFleets.add(lead.fleetId));
  return [...postRepairLeads(context), ...routeHealthLeads(context), ...haul, ...mine, ...move, ...trade.filter(lead => !scanFleets.has(lead.fleetId)), ...escort, ...clear, ...patrol, ...scan, ...exploreLeads(context, busyFleets).filter(lead => !scanFleets.has(lead.fleetId)), ...growthLeads(state)]
    .filter(lead => !dismissed.has(lead.id))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
