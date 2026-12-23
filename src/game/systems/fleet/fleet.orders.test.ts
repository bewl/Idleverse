import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { jumpsFrom } from '@/game/selectors/mapLens';
import { travelProfile } from '@/game/selectors/trade';
import { advanceFleetOrders, issueFleetGroupOrder } from '@/game/systems/fleet/fleet.orders';
import { runTick } from '@/game/core/tickRunner';

const FLEET = 'fleet-starter';

function idleState() {
  const state = structuredClone(createInitialState());
  for (const ship of Object.values(state.systems.fleet.ships)) {
    ship.activity = 'idle';
    ship.assignedBeltId = undefined;
  }
  return state;
}

function systemJumpsAway(jumps: number) {
  const state = idleState();
  const systems = generateGalaxy(state.galaxy.seed);
  const counts = jumpsFrom(systems, 'home', travelProfile(state, FLEET).jumpRangeLY);
  const target = systems.find(system => counts.get(system.id) === jumps);
  if (!target) throw new Error(`no system ${jumps} jumps from home`);
  return { state, target };
}

describe('fleet orders', () => {
  it('reports every system a fleet passes through, in order, once it has flown there', () => {
    const { state, target } = systemJumpsAway(3);
    const ordered = issueFleetGroupOrder(state, FLEET, target.id, 'shortest', false, state.lastUpdatedAt);
    if (!ordered) throw new Error('order refused');
    const route = ordered.systems.fleet.fleets[FLEET].fleetOrder!.route;
    const later = ordered.lastUpdatedAt + 24 * 3600 * 1000;
    const result = advanceFleetOrders(ordered, later);
    expect(result.enteredSystemIds).toEqual(route.slice(1));
    expect(result.newState.systems.fleet.fleets[FLEET].currentSystemId).toBe(target.id);
  });

  it('marks the systems a fleet flies through as visited', () => {
    const { state, target } = systemJumpsAway(2);
    const ordered = issueFleetGroupOrder(state, FLEET, target.id, 'shortest', false, state.lastUpdatedAt);
    if (!ordered) throw new Error('order refused');
    const route = ordered.systems.fleet.fleets[FLEET].fleetOrder!.route;
    let current = ordered;
    for (let tick = 0; tick < 3600 && current.systems.fleet.fleets[FLEET].fleetOrder; tick += 1) {
      current = runTick(current, 1).newState;
    }
    for (const systemId of route) expect(current.galaxy.visitedSystems[systemId]).toBe(true);
  });
});
