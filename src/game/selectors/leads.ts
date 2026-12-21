import type { GameState, TradeRouteMode } from '@/types/game.types';
import type { StarSystem, SystemSecurity } from '@/types/galaxy.types';
import { findRoute } from '@/game/galaxy/route.logic';
import { RESOURCE_REGISTRY } from '@/game/resources/resourceRegistry';
import { estimatePathSeconds } from '@/game/systems/fleet/fleet.orders';
import { selectFleetSummaries, type FleetSummary } from '@/game/selectors/fleets';
import { HAUL_PROMPT_FRACTION, canDispatchHaulers, canHaulFleetToHq } from '@/game/selectors/fleetActions';
import { beltDeposits, readyMiningWings, wingRateAt, type BeltDeposit } from '@/game/selectors/system';
import { exportOpportunities, importOpportunities, tradeOpportunities, travelProfile, type TradeOpportunity } from '@/game/selectors/trade';
import { jumpsFrom } from '@/game/selectors/mapLens';

/** <summary>What a lead suggests doing.</summary> */
export type LeadKind = 'mine' | 'move' | 'haul' | 'trade';

/** <summary>An order given from the map, by confirming a lead or picking a system action, in terms of actions the game already supports.</summary> */
export type LeadOrder =
  | { type: 'mine'; fleetId: string; wingId: string; beltId: string }
  | { type: 'move'; fleetId: string; destinationId: string }
  | { type: 'haul'; fleetId: string }
  | { type: 'dispatch'; fleetId: string }
  | { type: 'patrol'; fleetId: string }
  | { type: 'endCombat'; fleetId: string }
  | { type: 'cancelMove'; fleetId: string }
  | { type: 'toggleRoute'; routeId: string }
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

/** <summary>How a lead's payoff is measured: ISK per hour, ore units per hour, or cargo volume moved.</summary> */
export type LeadPayoffUnit = 'isk-hour' | 'ore-hour' | 'cargo';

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
}

/** <summary>The most leads shown at once.</summary> */
export const LEAD_LIMIT = 5;

/** <summary>How many jumps away an idle mining fleet looks for a free belt.</summary> */
export const MOVE_SEARCH_JUMPS = 4;

/** <summary>The hold fraction at which a haul lead is marked urgent.</summary> */
export const URGENT_HOLD_FRACTION = 0.9;

const TRADE_FLEET_LIMIT = 2;

const KIND_WEIGHT: Record<LeadKind, number> = { haul: 400, mine: 300, move: 200, trade: 100 };

const SECURITY_COST: Record<SystemSecurity, number> = { highsec: 0, lowsec: 1.5, nullsec: 4 };

interface LeadContext {
  state: GameState;
  systems: StarSystem[];
  systemById: Map<string, StarSystem>;
  summaries: FleetSummary[];
  onRoute: Set<string>;
}

function systemName(context: LeadContext, systemId: string): string {
  return context.systemById.get(systemId)?.name ?? systemId;
}

function goodName(resourceId: string): string {
  return RESOURCE_REGISTRY[resourceId]?.name ?? resourceId;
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

function isFree(context: LeadContext, summary: FleetSummary): boolean {
  const fleet = context.state.systems.fleet.fleets[summary.id];
  return !!fleet && !fleet.fleetOrder && !fleet.combatOrder && summary.shipCount > 0 && !context.onRoute.has(summary.id);
}

function mineLeads(context: LeadContext): Lead[] {
  const { state } = context;
  const leads: Lead[] = [];
  for (const summary of context.summaries) {
    if (!isFree(context, summary)) continue;
    const system = context.systemById.get(summary.systemId);
    if (!system) continue;
    const idleWings = readyMiningWings(state, summary.systemId).filter(wing => wing.fleetId === summary.id && !wing.currentBeltId);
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
        reason: `${wing.wingName} is idle in ${system.name}, right next to ${best.deposit.name}.`,
        fleetId: summary.id,
        fleetName: summary.name,
        path: [system.id],
        legSecurity: [],
        travelSeconds: 0,
        payoff: { amount: perHour, unit: 'ore-hour' },
        urgent: false,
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
    if (summary.kind !== 'mining' || summary.state !== 'idle' || fleetsWithMineLead.has(summary.id) || !isFree(context, summary)) continue;
    const here = context.systemById.get(summary.systemId);
    if (!here || usableDeposits(state, here).length > 0) continue;
    const profile = travelProfile(state, summary.id);
    const jumps = jumpsFrom(systems, summary.systemId, profile.jumpRangeLY, state.galaxy.seed);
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
      reason: `${summary.name} is idle and ${here.name} has no free belt. ${best.system.name}, ${jumpsWord(route.hops)} away, has ${names}.`,
      fleetId: summary.id,
      fleetName: summary.name,
      path: route.path,
      legSecurity: route.legSecurity,
      travelSeconds: route.travelSeconds,
      payoff: null,
      urgent: false,
      score: KIND_WEIGHT.move + Math.max(0, 50 - route.hops * 10),
      order: { type: 'move', fleetId: summary.id, destinationId: best.system.id },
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
}

function tradeLeads(context: LeadContext): Lead[] {
  const { state, systems } = context;
  const tradeLevel = state.systems.skills.levels['trade'] ?? 0;
  const routes = state.systems.fleet.tradeRoutes ?? [];
  if (tradeLevel < 3 || routes.length >= Math.max(0, tradeLevel - 2)) return [];
  const hqSystemId = state.systems.factions.homeStationSystemId;
  const fleets = context.summaries
    .filter(summary => summary.state === 'idle' && isFree(context, summary))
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
    const best = candidates.filter(candidate => candidate.iskPerHour > 0 && candidate.amount > 0).sort((a, b) => b.iskPerHour - a.iskPerHour)[0];
    if (!best) continue;
    const { run, mode } = best;
    const good = goodName(run.resourceId);
    const fromName = systemName(context, run.fromSystemId);
    const toName = systemName(context, run.toSystemId);
    const away = jumpsWord(run.hops);
    const reason = mode === 'export'
      ? `${summary.name} is idle at HQ. The ${good} you hold sells for more in ${toName}, ${away} away.`
      : mode === 'import'
        ? `Your factory needs ${good}, and ${fromName} sells it for less than HQ. ${summary.name} is idle here.`
        : `${summary.name} is idle. ${fromName} sells ${good} cheaply and ${toName}, ${away} away, pays more.`;
    const security = findRoute(systems, run.fromSystemId, run.toSystemId, travelProfile(state, summary.id).jumpRangeLY);
    leads.push({
      id: `trade|${summary.id}|${mode}|${run.resourceId}|${run.toSystemId}`,
      kind: 'trade',
      systemId: run.toSystemId,
      title: mode === 'import' ? `Bring ${good} home from ${fromName}` : `Trade ${good} to ${toName}`,
      reason,
      fleetId: summary.id,
      fleetName: summary.name,
      path: run.path,
      legSecurity: security?.legSecurity ?? [],
      travelSeconds: run.roundTripSeconds / 2,
      payoff: { amount: best.iskPerHour, unit: 'isk-hour' },
      urgent: false,
      score: KIND_WEIGHT.trade + Math.min(99, Math.log10(1 + best.iskPerHour) * 10),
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

/**
 * <summary>Suggested next moves for the player, worked out from what the game already calculates: idle mining wings and free belts, holds ready to haul, idle mining fleets with no belt nearby, and, with Trade III and a free route slot, the best run for an idle fleet. Only unlocked actions are suggested.</summary>
 * <param name="systems">Every system in the galaxy.</param>
 * <param name="dismissed">Lead ids the player has set aside; they are left out.</param>
 * <param name="limit">The most leads to return.</param>
 * <returns>Leads, most pressing first.</returns>
 */
export function selectLeads(state: GameState, systems: StarSystem[], dismissed: ReadonlySet<string> = new Set(), limit = LEAD_LIMIT): Lead[] {
  const context: LeadContext = {
    state,
    systems,
    systemById: new Map(systems.map(system => [system.id, system])),
    summaries: selectFleetSummaries(state),
    onRoute: new Set((state.systems.fleet.tradeRoutes ?? []).map(route => route.fleetId)),
  };
  const mine = mineLeads(context);
  const fleetsWithMineLead = new Set(mine.map(lead => lead.fleetId));
  return [...haulLeads(context), ...mine, ...moveLeads(context, fleetsWithMineLead), ...tradeLeads(context)]
    .filter(lead => !dismissed.has(lead.id))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
