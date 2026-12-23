import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { assignWingToMiningBelt } from '@/game/systems/fleet/wings.logic';
import { issueFleetGroupOrder } from '@/game/systems/fleet/fleet.orders';
import { jumpsFrom } from '@/game/selectors/mapLens';
import { travelProfile } from '@/game/selectors/trade';
import { selectSystemActions } from '@/game/selectors/systemActions';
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

function neighbour(state: GameState) {
  const systems = generateGalaxy(state.galaxy.seed);
  const jumps = jumpsFrom(systems, 'home', travelProfile(state, FLEET).jumpRangeLY);
  const target = systems.find(system => jumps.get(system.id) === 1);
  if (!target) throw new Error('no system one jump from home');
  return { systems, target };
}

describe('system actions', () => {
  it('always offers the inspector views', () => {
    const state = fresh();
    const views = selectSystemActions(state, generateGalaxy(state.galaxy.seed), 'home').filter(action => action.group === 'view');
    expect(views.map(action => action.view)).toEqual(['intel', 'trade', 'route']);
  });

  it('offers mining for an idle wing where it sits, and the game accepts the order', () => {
    const state = idle(fresh());
    const mine = selectSystemActions(state, generateGalaxy(state.galaxy.seed), 'home').find(action => action.order?.type === 'mine');
    expect(mine?.group).toBe('here');
    expect(mine?.payoff?.unit).toBe('ore-hour');
    if (mine?.order?.type !== 'mine') throw new Error('expected a mine order');
    expect(assignWingToMiningBelt(state, mine.order.fleetId, mine.order.wingId, mine.order.beltId)).not.toBeNull();
  });

  it('offers to send a free fleet to another system with its route and flight time, and the game accepts it', () => {
    const state = idle(fresh());
    const { systems, target } = neighbour(state);
    const send = selectSystemActions(state, systems, target.id).find(action => action.group === 'send');
    expect(send?.fleetId).toBe(FLEET);
    expect(send?.path[0]).toBe('home');
    expect(send?.path[send.path.length - 1]).toBe(target.id);
    expect(send?.hops).toBe(1);
    expect(send?.travelSeconds).toBeGreaterThan(0);
    if (send?.order?.type !== 'move') throw new Error('expected a move order');
    expect(issueFleetGroupOrder(state, send.order.fleetId, send.order.destinationId, 'shortest', false, Date.now())).not.toBeNull();
  });

  it('does not offer to send a fleet that flies a trade route', () => {
    const state = idle(fresh());
    const { systems, target } = neighbour(state);
    state.systems.fleet.tradeRoutes = [{
      id: 'r1', name: 'Run', fleetId: FLEET, fromSystemId: 'home', toSystemId: target.id, resourceId: 'ferrite', amountPerRun: 1,
      enabled: true, inTransit: 0, buyCostForTransit: 0, lastRunProfit: null, totalRunsCompleted: 0, mode: 'trade',
    }];
    const actions = selectSystemActions(state, systems, target.id);
    expect(actions.some(action => action.group === 'send')).toBe(false);
    const toggle = actions.find(action => action.order?.type === 'toggleRoute');
    expect(toggle?.label).toBe('Pause Run');
  });

  it('offers to stop a trip heading to the system and to recall a fleet parked away from HQ', () => {
    const state = idle(fresh());
    const { systems, target } = neighbour(state);
    const moving = issueFleetGroupOrder(state, FLEET, target.id, 'shortest', false, Date.now())!;
    expect(selectSystemActions(moving, systems, target.id).some(action => action.order?.type === 'cancelMove')).toBe(true);

    const fleet = state.systems.fleet.fleets[FLEET];
    fleet.currentSystemId = target.id;
    for (const shipId of fleet.shipIds) state.systems.fleet.ships[shipId].systemId = target.id;
    const recall = selectSystemActions(state, systems, target.id).find(action => action.id === `recall|${FLEET}`);
    expect(recall?.order).toEqual({ type: 'move', fleetId: FLEET, destinationId: 'home' });
    expect(recall?.path[recall.path.length - 1]).toBe('home');
  });

  it('names nothing and promises no belts at a system the player has not charted', () => {
    const state = idle(fresh());
    const { systems, target } = neighbour(state);
    delete state.galaxy.visitedSystems[target.id];
    const actions = selectSystemActions(state, systems, target.id);
    expect(actions.length).toBeGreaterThan(0);
    for (const action of actions) expect(`${action.label} ${action.reason}`).not.toContain(target.name);
    expect(actions.find(action => action.group === 'send')?.reason).toContain('charts the system');
  });

  it('offers nothing for a system that does not exist', () => {
    const state = fresh();
    expect(selectSystemActions(state, generateGalaxy(state.galaxy.seed), 'nowhere')).toEqual([]);
  });
});
