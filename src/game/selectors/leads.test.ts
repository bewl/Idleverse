import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { generateGalaxy, getSystemById } from '@/game/galaxy/galaxy.gen';
import { assignWingToMiningBelt } from '@/game/systems/fleet/wings.logic';
import { selectFleetSummaries } from '@/game/selectors/fleets';
import { beltDeposits } from '@/game/selectors/system';
import { selectLeads, MOVE_SEARCH_JUMPS } from '@/game/selectors/leads';
import { jumpsFrom } from '@/game/selectors/mapLens';
import { travelProfile } from '@/game/selectors/trade';
import type { GameState } from '@/types/game.types';

const FLEET = 'fleet-starter';

function fresh(): GameState {
  return structuredClone(createInitialState());
}

function idle(state: GameState): GameState {
  for (const ship of Object.values(state.systems.fleet.ships)) {
    ship.activity = 'idle';
    ship.assignedBeltId = undefined;
  }
  return state;
}

function moveFleet(state: GameState, systemId: string): GameState {
  const fleet = state.systems.fleet.fleets[FLEET];
  fleet.currentSystemId = systemId;
  for (const shipId of fleet.shipIds) state.systems.fleet.ships[shipId].systemId = systemId;
  return state;
}

describe('leads', () => {
  it('suggests no fleet orders while the starter fleet is busy mining at HQ, only the Broker seat licence', () => {
    const state = fresh();
    state.resources.credits = 50_000;
    const leads = selectLeads(state, generateGalaxy(state.galaxy.seed));
    expect(leads.map(lead => lead.order)).toEqual([{ type: 'licence', id: 'broker-seat', step: 1 }]);
  });

  it('suggests mining a free belt for an idle wing, and the order it gives is accepted by the game', () => {
    const state = idle(fresh());
    const leads = selectLeads(state, generateGalaxy(state.galaxy.seed));
    const mine = leads.find(lead => lead.kind === 'mine');
    expect(mine).toBeDefined();
    expect(mine!.systemId).toBe(state.galaxy.currentSystemId);
    expect(mine!.payoff?.unit).toBe('ore-hour');
    expect(mine!.payoff!.amount).toBeGreaterThan(0);
    if (mine!.order.type !== 'mine') throw new Error('expected a mine order');
    expect(assignWingToMiningBelt(state, mine!.order.fleetId, mine!.order.wingId, mine!.order.beltId)).not.toBeNull();
  });

  it('leaves out dismissed leads', () => {
    const state = idle(fresh());
    const systems = generateGalaxy(state.galaxy.seed);
    const first = selectLeads(state, systems);
    expect(first.length).toBeGreaterThan(0);
    const again = selectLeads(state, systems, new Set(first.map(lead => lead.id)));
    expect(again.some(lead => first.some(old => old.id === lead.id))).toBe(false);
  });

  it('sends an idle mining fleet with no usable belt to a nearby system that has one', () => {
    const state = idle(fresh());
    const systems = generateGalaxy(state.galaxy.seed);
    const range = travelProfile(state, FLEET).jumpRangeLY;
    const reach = jumpsFrom(systems, state.galaxy.currentSystemId, range);
    const usable = (systemId: string) => getSystemById(state.galaxy.seed, systemId).bodies
      .flatMap(body => beltDeposits(state, systemId, body))
      .some(deposit => deposit.status === 'free' || deposit.status === 'mining');
    const stuck = systems.find(system => (reach.get(system.id) ?? 99) >= 1 && (reach.get(system.id) ?? 99) <= 2 && !usable(system.id));
    if (!stuck) throw new Error('no nearby system without a usable belt');
    moveFleet(state, stuck.id);
    const leads = selectLeads(state, systems);
    expect(leads.some(lead => lead.kind === 'mine')).toBe(false);
    const move = leads.find(lead => lead.kind === 'move');
    expect(move).toBeDefined();
    expect(usable(move!.systemId)).toBe(true);
    expect(move!.path[0]).toBe(stuck.id);
    expect(move!.path[move!.path.length - 1]).toBe(move!.systemId);
    expect(move!.path.length - 1).toBeLessThanOrEqual(MOVE_SEARCH_JUMPS);
    expect(move!.order).toEqual({ type: 'move', fleetId: FLEET, destinationId: move!.systemId });
  });

  it('asks for a haul when a fleet away from HQ has a nearly full hold, marked urgent near full', () => {
    const state = fresh();
    const systems = generateGalaxy(state.galaxy.seed);
    const range = travelProfile(state, FLEET).jumpRangeLY;
    const reach = jumpsFrom(systems, state.galaxy.currentSystemId, range);
    const away = systems.find(system => reach.get(system.id) === 1);
    if (!away) throw new Error('no neighbour system');
    moveFleet(state, away.id);
    const capacity = selectFleetSummaries(state).find(summary => summary.id === FLEET)!.holdCapacity;
    state.systems.fleet.fleets[FLEET].cargoHold = { ferrock: capacity * 0.95 };
    const haul = selectLeads(state, systems).find(lead => lead.kind === 'haul');
    expect(haul).toBeDefined();
    expect(haul!.urgent).toBe(true);
    expect(haul!.order).toEqual({ type: 'haul', fleetId: FLEET });
    expect(haul!.path[haul!.path.length - 1]).toBe(state.systems.factions.homeStationSystemId);
  });

  it('leaves a fleet that runs a trade route alone', () => {
    const state = idle(fresh());
    state.systems.fleet.tradeRoutes = [{
      id: 'route-test', name: 'Test', fleetId: FLEET, fromSystemId: state.galaxy.currentSystemId, toSystemId: state.galaxy.currentSystemId,
      resourceId: 'ferrock', amountPerRun: 1, enabled: true, inTransit: 0, buyCostForTransit: 0, lastRunProfit: null, totalRunsCompleted: 0, mode: 'trade',
    }];
    expect(selectLeads(state, generateGalaxy(state.galaxy.seed)).filter(lead => lead.fleetId === FLEET)).toEqual([]);
  });

  it('offers no trade lead without the Trade routes licence', () => {
    const state = idle(fresh());
    state.licences = { 'broker-seat': 1 };
    for (const system of generateGalaxy(state.galaxy.seed).slice(0, 40)) state.galaxy.visitedSystems[system.id] = true;
    expect(selectLeads(state, generateGalaxy(state.galaxy.seed), new Set(), 20).some(lead => lead.kind === 'trade')).toBe(false);
  });
});
