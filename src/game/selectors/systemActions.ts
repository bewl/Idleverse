import type { GameState } from '@/types/game.types';
import type { StarSystem, SystemSecurity } from '@/types/galaxy.types';
import { RESOURCE_REGISTRY } from '@/game/resources/resourceRegistry';
import { POST_TIERS, planPost } from '@/game/systems/factions/posts';
import { issuePatrolOrderInState } from '@/game/systems/combat/combat.logic';
import { selectFleetSummaries, type FleetSummary } from '@/game/selectors/fleets';
import { canDispatchHaulers, canHaulFleetToHq } from '@/game/selectors/fleetActions';
import { readyMiningWings, wingRateAt, type BeltDeposit } from '@/game/selectors/system';
import { planTravel, scanFacts, usableDeposits, type LeadFact, type LeadOrder, type LeadPayoffUnit } from '@/game/selectors/leads';
import { systemById } from '@/game/galaxy/jumpGraph';
import { isCharted } from '@/game/galaxy/charted';
import { scanOdds } from '@/game/selectors/scans';

/** <summary>Where an action sits in the system menu: work for fleets already here, fleets to send, running operations to change, or other views of the system.</summary> */
export type SystemActionGroup = 'here' | 'send' | 'manage' | 'view';

/** <summary>A panel of the map inspector an action can open.</summary> */
export type SystemActionView = 'intel' | 'trade' | 'route';

/** <summary>One thing the player can do at a system, with what it costs and what it gives, so it can be previewed before it is chosen.</summary> */
export interface SystemAction {
  id: string;
  group: SystemActionGroup;
  label: string;
  reason: string;
  fleetId: string | null;
  fleetName: string | null;
  path: string[];
  legSecurity: SystemSecurity[];
  hops: number;
  travelSeconds: number;
  payoff: { amount: number; unit: LeadPayoffUnit } | null;
  /** <summary>More facts for the preview, under the fleet and route.</summary> */
  moreFacts?: LeadFact[];
  order: LeadOrder | null;
  view: SystemActionView | null;
}

/** <summary>True when an action sends a fleet somewhere, so it is previewed and confirmed before it is given.</summary> */
export function needsConfirm(action: SystemAction): boolean {
  return action.order !== null && action.path.length >= 2;
}

/** <summary>The most fleets offered for sending to a system; the closest are listed first.</summary> */
export const SEND_FLEET_LIMIT = 3;

function base(id: string, group: SystemActionGroup, label: string, reason: string): SystemAction {
  return {
    id, group, label, reason,
    fleetId: null, fleetName: null,
    path: [], legSecurity: [], hops: 0, travelSeconds: 0,
    payoff: null, order: null, view: null,
  };
}

function fleetAction(summary: FleetSummary, action: SystemAction): SystemAction {
  return { ...action, fleetId: summary.id, fleetName: summary.name };
}

function hereActions(state: GameState, systems: StarSystem[], system: StarSystem, summaries: FleetSummary[], onRoute: Set<string>): SystemAction[] {
  const actions: SystemAction[] = [];
  const hqSystemId = state.systems.factions.homeStationSystemId;
  const deposits = usableDeposits(state, system);
  const wings = readyMiningWings(state, system.id);
  for (const summary of summaries) {
    const fleet = state.systems.fleet.fleets[summary.id];
    if (!fleet || fleet.fleetOrder || summary.systemId !== system.id || summary.shipCount === 0 || onRoute.has(summary.id)) continue;

    for (const wing of wings.filter(candidate => candidate.fleetId === summary.id && !candidate.currentBeltId)) {
      let best: { deposit: BeltDeposit; rate: number } | null = null;
      for (const deposit of deposits) {
        const rate = wingRateAt(state, wing.fleetId, wing.wingId, deposit.beltId) ?? 0;
        if (rate > 0 && (!best || rate > best.rate)) best = { deposit, rate };
      }
      if (!best) continue;
      actions.push(fleetAction(summary, {
        ...base(`mine|${wing.fleetId}|${wing.wingId}|${best.deposit.beltId}`, 'here', `Mine ${best.deposit.name}`,
          `${wing.wingName} is idle here. ${best.deposit.name} is the best belt it can work.`),
        path: [system.id],
        payoff: { amount: best.rate * 3600, unit: 'ore-hour' },
        order: { type: 'mine', fleetId: wing.fleetId, wingId: wing.wingId, beltId: best.deposit.beltId },
      }));
    }

    if (hqSystemId && summary.holdUsed > 0) {
      const dispatch = canDispatchHaulers(state, summary.id);
      if (dispatch || (system.id !== hqSystemId && canHaulFleetToHq(state, summary.id))) {
        const trip = system.id === hqSystemId ? null : planTravel(state, systems, summary.id, system.id, hqSystemId);
        actions.push(fleetAction(summary, {
          ...base(`haul|${summary.id}`, 'here', dispatch ? `Send ${summary.name}'s haulers to HQ` : `Haul ${summary.name}'s ore to HQ`,
            dispatch ? 'The haulers carry the ore home while the miners keep working.' : 'The whole fleet flies the ore home, then comes back.'),
          path: trip?.path ?? [],
          payoff: { amount: summary.holdUsed, unit: 'cargo' },
          order: dispatch ? { type: 'dispatch', fleetId: summary.id } : { type: 'haul', fleetId: summary.id },
        }));
      }
    }

    if (state.unlocks['system-exploration'] && !fleet.isScanning && !fleet.combatOrder && !fleet.joinFleetId) {
      actions.push(fleetAction(summary, {
        ...base(`explore|${summary.id}|${system.id}`, 'here', `Explore with ${summary.name}`, 'The fleet scans for signals and works the sites it finds: archives and ruins, ore pockets, and hideouts it can beat.'),
        path: [system.id],
        order: { type: 'explore', fleetId: summary.id, systemId: system.id },
      }));
    }

    if (!fleet.combatOrder && system.security !== 'highsec' && issuePatrolOrderInState(state, summary.id)) {
      actions.push(fleetAction(summary, {
        ...base(`patrol|${summary.id}`, 'here', `Patrol with ${summary.name}`, 'The fleet engages hostiles here as they appear and earns bounties.'),
        path: [system.id],
        order: { type: 'patrol', fleetId: summary.id },
      }));
    }
  }
  return actions;
}

function sendActions(state: GameState, systems: StarSystem[], system: StarSystem, summaries: FleetSummary[], onRoute: Set<string>): SystemAction[] {
  const charted = isCharted(state.galaxy, system.id);
  const beltCount = charted ? usableDeposits(state, system).length : 0;
  const actions: SystemAction[] = [];
  for (const summary of summaries) {
    const fleet = state.systems.fleet.fleets[summary.id];
    if (!fleet || fleet.fleetOrder || fleet.combatOrder || summary.shipCount === 0 || onRoute.has(summary.id) || summary.systemId === system.id) continue;
    const trip = planTravel(state, systems, summary.id, summary.systemId, system.id);
    if (!trip) continue;
    const working = summary.state !== 'idle';
    const reason = summary.kind === 'mining' && beltCount > 0
      ? `${system.name} has ${beltCount === 1 ? 'a belt' : `${beltCount} belts`} it can mine on arrival.`
      : charted ? `${summary.name} flies here and waits for orders.` : `${summary.name} flies here, charts the system and waits for orders.`;
    actions.push(fleetAction(summary, {
      ...base(`move|${summary.id}|${system.id}`, 'send', `Send ${summary.name} here`, working ? `${reason} It stops its current work to go.` : reason),
      path: trip.path,
      legSecurity: trip.legSecurity,
      hops: trip.hops,
      travelSeconds: trip.travelSeconds,
      order: { type: 'move', fleetId: summary.id, destinationId: system.id },
    }));
  }
  const sorted = actions.sort((a, b) => a.travelSeconds - b.travelSeconds).slice(0, SEND_FLEET_LIMIT);
  const explorer = state.unlocks['system-exploration'] ? sorted.find(action => action.fleetId && summaries.find(summary => summary.id === action.fleetId)?.state === 'idle') : undefined;
  if (explorer?.fleetId && explorer.fleetName) {
    const odds = scanOdds(state, state.systems.fleet.fleets[explorer.fleetId], system);
    sorted.push({
      ...explorer,
      payoff: { amount: odds.worth, unit: 'find' },
      moreFacts: scanFacts(state, odds),
      id: `explore|${explorer.fleetId}|${system.id}`,
      label: `Explore here with ${explorer.fleetName}`,
      reason: `${explorer.fleetName} flies here, scans for signals and works the sites it finds.`,
      order: { type: 'explore', fleetId: explorer.fleetId, systemId: system.id },
    });
  }
  return sorted;
}

function manageActions(state: GameState, systems: StarSystem[], system: StarSystem, summaries: FleetSummary[]): SystemAction[] {
  const actions: SystemAction[] = [];
  const names = new Map(systems.map(candidate => [candidate.id, candidate.name]));
  const hqSystemId = state.systems.factions.homeStationSystemId;

  const post = planPost(state, system.id);
  if (post.action && post.tier && post.blockers.length === 0) {
    const name = POST_TIERS[post.tier].name;
    const label = post.action === 'anchor' ? `Anchor a ${name} here` : post.action === 'upgrade' ? `Upgrade the post to a ${name}` : 'Repair the post';
    actions.push({
      ...base(`post|${system.id}`, 'manage', label, post.action === 'repair' ? 'Raiders damaged it. Repairing brings its effects back.' : 'Uses the materials at HQ. The details are in the system inspector.'),
      order: { type: 'advancePost', systemId: system.id },
    });
  }

  for (const route of state.systems.fleet.tradeRoutes ?? []) {
    if (route.fromSystemId !== system.id && route.toSystemId !== system.id) continue;
    const good = RESOURCE_REGISTRY[route.resourceId]?.name ?? route.resourceId;
    const other = route.fromSystemId === system.id ? route.toSystemId : route.fromSystemId;
    actions.push({
      ...base(`toggle|${route.id}`, 'manage', `${route.enabled ? 'Pause' : 'Resume'} ${route.name}`,
        `${good} between here and ${names.get(other) ?? other}. ${route.enabled ? 'The fleet finishes its current run first.' : 'The fleet picks the route back up.'}`),
      order: { type: 'toggleRoute', routeId: route.id },
    });
  }

  for (const summary of summaries) {
    const fleet = state.systems.fleet.fleets[summary.id];
    if (!fleet) continue;
    if (fleet.fleetOrder && fleet.fleetOrder.destinationSystemId === system.id) {
      actions.push(fleetAction(summary, {
        ...base(`cancel|${summary.id}`, 'manage', `Stop ${summary.name}'s trip here`, 'The fleet halts at its next system.'),
        order: { type: 'cancelMove', fleetId: summary.id },
      }));
      continue;
    }
    if (fleet.fleetOrder || summary.systemId !== system.id) continue;
    if (fleet.combatOrder) {
      actions.push(fleetAction(summary, {
        ...base(`endCombat|${summary.id}`, 'manage', `End ${summary.name}'s ${fleet.combatOrder.type}`, 'The fleet stops fighting and waits here.'),
        order: { type: 'endCombat', fleetId: summary.id },
      }));
    }
    if (hqSystemId && system.id !== hqSystemId) {
      const trip = planTravel(state, systems, summary.id, system.id, hqSystemId);
      if (trip) {
        actions.push(fleetAction(summary, {
          ...base(`recall|${summary.id}`, 'manage', `Recall ${summary.name} to HQ`, 'The fleet stops what it is doing and flies home.'),
          path: trip.path,
          legSecurity: trip.legSecurity,
          hops: trip.hops,
          travelSeconds: trip.travelSeconds,
          order: { type: 'move', fleetId: summary.id, destinationId: hqSystemId },
        }));
      }
    }
  }
  return actions;
}

function viewActions(system: StarSystem, visited: boolean): SystemAction[] {
  return [
    { ...base('view|intel', 'view', 'Inspect', visited ? `Details for ${system.name}.` : 'Nothing is known about it yet.'), view: 'intel' },
    { ...base('view|trade', 'view', 'Buy and trade here', visited ? 'Goods for sale, your goods there and trade runs.' : 'Needs a visit to see prices.'), view: 'trade' },
    { ...base('view|route', 'view', 'Plan a route here', 'Open the route planner with this system as the destination.'), view: 'route' },
  ];
}

/**
 * <summary>Everything the player can do at one system, for the map's right-click menu: work for fleets already there, the closest free fleets to send, changes to operations running there, and other views. Only actions the game would accept now are offered.</summary>
 * <param name="systems">Every system in the galaxy.</param>
 * <param name="systemId">The system that was picked.</param>
 * <returns>Actions in menu order, or none when the system does not exist.</returns>
 */
export function selectSystemActions(state: GameState, systems: StarSystem[], systemId: string): SystemAction[] {
  const system = systemById(systems, systemId);
  if (!system) return [];
  const summaries = selectFleetSummaries(state);
  const onRoute = new Set((state.systems.fleet.tradeRoutes ?? []).filter(route => route.enabled).map(route => route.fleetId));
  return [
    ...hereActions(state, systems, system, summaries, onRoute),
    ...sendActions(state, systems, system, summaries, onRoute),
    ...manageActions(state, systems, system, summaries),
    ...viewActions(system, isCharted(state.galaxy, system.id)),
  ];
}
