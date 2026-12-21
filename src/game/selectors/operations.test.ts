import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { selectSystemOperations } from '@/game/selectors/operations';
import type { GameState } from '@/types/game.types';

const FLEET = 'fleet-starter';

function fresh(): GameState {
  return structuredClone(createInitialState());
}

describe('system operations', () => {
  it('marks HQ and the starter fleet mining there', () => {
    const state = fresh();
    const ops = selectSystemOperations(state, generateGalaxy(state.galaxy.seed));
    const home = ops.get('home');
    expect(home?.kinds).toEqual(['hq', 'mining']);
    expect(home?.entries.some(entry => entry.kind === 'mining' && entry.text.includes('Mining Wing Alpha'))).toBe(true);
    expect(ops.size).toBe(1);
  });

  it('shows production at HQ only while industry is queued', () => {
    const state = fresh();
    state.systems.manufacturing.queue = [{ recipeId: 'x' } as never];
    const ops = selectSystemOperations(state, generateGalaxy(state.galaxy.seed));
    expect(ops.get('home')?.kinds).toContain('production');
    expect(ops.get('home')?.entries).toContainEqual({ kind: 'production', text: 'Factory: 1 job queued' });
  });

  it('marks both ends of an enabled trade route and skips paused ones', () => {
    const state = fresh();
    const systems = generateGalaxy(state.galaxy.seed);
    const [a, b, c] = systems.filter(system => system.id !== 'home');
    const route = {
      id: 'r1', name: 'Run', fleetId: FLEET, fromSystemId: a.id, toSystemId: b.id, resourceId: 'ferrite', amountPerRun: 1,
      enabled: true, inTransit: 0, buyCostForTransit: 0, lastRunProfit: null, totalRunsCompleted: 0, mode: 'trade' as const,
    };
    state.systems.fleet.tradeRoutes = [route, { ...route, id: 'r2', fromSystemId: c.id, enabled: false }];
    const ops = selectSystemOperations(state, systems);
    expect(ops.get(a.id)?.kinds).toEqual(['trade']);
    expect(ops.get(b.id)?.kinds).toEqual(['trade']);
    expect(ops.get(b.id)?.entries[0].text).toContain(`from ${a.name}`);
    expect(ops.has(c.id)).toBe(false);
  });

  it('shows a fleet with no work as parked, and leaves out fleets in transit', () => {
    const state = fresh();
    for (const ship of Object.values(state.systems.fleet.ships)) {
      ship.activity = 'idle';
      ship.assignedBeltId = undefined;
    }
    expect(selectSystemOperations(state, generateGalaxy(state.galaxy.seed)).get('home')?.kinds).toEqual(['hq', 'fleet']);
    state.systems.fleet.fleets[FLEET].fleetOrder = { destinationSystemId: 'x', route: ['home', 'x'], currentLeg: 0 } as never;
    expect(selectSystemOperations(state, generateGalaxy(state.galaxy.seed)).get('home')?.kinds).toEqual(['hq']);
  });

  it('keeps a mining system marked while its fleet hauls ore to HQ and back', () => {
    const state = fresh();
    const systems = generateGalaxy(state.galaxy.seed);
    const site = systems.find(system => system.id !== 'home')!;
    const fleet = state.systems.fleet.fleets[FLEET];
    fleet.miningOriginSystemId = site.id;
    fleet.fleetOrder = { destinationSystemId: 'home', route: [site.id, 'home'], currentLeg: 0 } as never;
    for (const shipId of fleet.shipIds) {
      const ship = state.systems.fleet.ships[shipId];
      ship.activity = 'transport';
      ship.systemId = site.id;
      ship.assignedBeltId = 'belt-ferrock';
    }
    fleet.currentSystemId = site.id;
    let ops = selectSystemOperations(state, systems);
    expect(ops.get(site.id)?.kinds).toEqual(['mining']);
    expect(ops.get(site.id)?.entries[0].text).toContain('hauling ore to HQ');

    fleet.fleetOrder = null;
    fleet.currentSystemId = 'home';
    for (const shipId of fleet.shipIds) state.systems.fleet.ships[shipId].systemId = 'home';
    ops = selectSystemOperations(state, systems);
    expect(ops.get(site.id)?.kinds).toEqual(['mining']);
    expect(ops.get('home')?.kinds).toEqual(['hq', 'fleet']);
    expect(ops.get('home')?.entries).toContainEqual({ kind: 'fleet', text: 'Mining Wing Alpha: unloading at HQ' });
  });

  it('drops the mining mark once the fleet is sent somewhere without a mining trip', () => {
    const state = fresh();
    const fleet = state.systems.fleet.fleets[FLEET];
    fleet.fleetOrder = { destinationSystemId: 'x', route: ['home', 'x'], currentLeg: 0 } as never;
    for (const shipId of fleet.shipIds) state.systems.fleet.ships[shipId].activity = 'transport';
    expect(selectSystemOperations(state, generateGalaxy(state.galaxy.seed)).get('home')?.kinds).toEqual(['hq']);
  });

  it('keeps a patrol marked on the system its fleet is heading to', () => {
    const state = fresh();
    const systems = generateGalaxy(state.galaxy.seed);
    const target = systems.find(system => system.id !== 'home')!;
    const fleet = state.systems.fleet.fleets[FLEET];
    fleet.combatOrder = { type: 'patrol', lastCombatAt: 0 };
    fleet.fleetOrder = { destinationSystemId: target.id, route: ['home', target.id], currentLeg: 0 } as never;
    for (const shipId of fleet.shipIds) state.systems.fleet.ships[shipId].activity = 'transport';
    const ops = selectSystemOperations(state, systems);
    expect(ops.get(target.id)?.kinds).toEqual(['combat']);
    expect(ops.get('home')?.kinds).toEqual(['hq']);
  });

  it('does not call a fleet parked while it waits between trade runs', () => {
    const state = fresh();
    const systems = generateGalaxy(state.galaxy.seed);
    const [a, b] = systems.filter(system => system.id !== 'home');
    for (const ship of Object.values(state.systems.fleet.ships)) {
      ship.activity = 'idle';
      ship.assignedBeltId = undefined;
    }
    state.systems.fleet.tradeRoutes = [{
      id: 'r1', name: 'Run', fleetId: FLEET, fromSystemId: a.id, toSystemId: b.id, resourceId: 'ferrite', amountPerRun: 1,
      enabled: true, inTransit: 0, buyCostForTransit: 0, lastRunProfit: null, totalRunsCompleted: 0, mode: 'trade',
    }];
    expect(selectSystemOperations(state, systems).get('home')?.kinds).toEqual(['hq']);
  });

  it('keeps outposts and queued refining marked with no fleet present', () => {
    const state = fresh();
    const systems = generateGalaxy(state.galaxy.seed);
    const site = systems.find(system => system.id !== 'home')!;
    state.systems.fleet.fleets[FLEET].fleetOrder = { destinationSystemId: 'x', route: ['home', 'x'], currentLeg: 0 } as never;
    state.systems.reprocessing.queue = [{} as never, {} as never];
    state.systems.factions.outposts = { [site.id]: { id: 'o1', systemId: site.id, name: 'Depot', builtAt: 0, level: 1 } as never };
    const ops = selectSystemOperations(state, systems);
    expect(ops.get(site.id)?.kinds).toEqual(['outpost']);
    expect(ops.get('home')?.entries).toContainEqual({ kind: 'production', text: 'Refinery: 2 batches queued' });
  });
});
