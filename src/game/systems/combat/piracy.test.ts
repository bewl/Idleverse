import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import {
  fleetSecurityRating,
  generateNpcGroupsForSystem,
  pathPirateRisk,
  resolveLadenAmbushes,
  systemAmbushChance,
} from '@/game/systems/combat/combat.logic';
import { AMBUSH_CARGO_LOSS, AMBUSH_CHANCE_CAP, AMBUSH_CHANCE_PER_GROUP, SECURITY_WING_NAME } from '@/game/systems/combat/combat.config';
import { tickFleetJoins } from '@/game/systems/fleet/fleet.logic';
import { tickTradeRoutes } from '@/game/systems/market/market.logic';
import { selectLeads } from '@/game/selectors/leads';
import type { GameState, ShipInstance, TradeRoute, WingType } from '@/types/game.types';

const NOW = 1_700_000_000_000;
const TRADER = 'fleet-trader';
const GUARD = 'fleet-guard';

function lowsecWithGroups(state: GameState): string {
  const system = generateGalaxy(state.galaxy.seed).find(s => s.security === 'lowsec' && generateNpcGroupsForSystem(state.galaxy.seed, s.id).length > 0);
  if (!system) throw new Error('no Dim space system with hostiles');
  return system.id;
}

function addFleet(state: GameState, fleetId: string, wings: Array<{ type: WingType; hulls: string[] }>, systemId: string): void {
  const starter = state.systems.fleet.ships['ship-starter'];
  const template = state.systems.fleet.fleets['fleet-starter'];
  const allIds: string[] = [];
  const builtWings = wings.map((wing, wingIndex) => {
    const shipIds = wing.hulls.map((hull, index) => {
      const id = `${fleetId}-ship-${wingIndex}-${index}`;
      const ship: ShipInstance = { ...structuredClone(starter), id, shipDefinitionId: hull, activity: 'idle', assignedBeltId: undefined, assignedPilotId: null, fleetId, systemId, hullDamage: 0 };
      state.systems.fleet.ships[id] = ship;
      return id;
    });
    allIds.push(...shipIds);
    return { ...structuredClone(template.wings[0]), id: `${fleetId}-wing-${wingIndex}`, name: `${wing.type} wing`, type: wing.type, shipIds };
  });
  state.systems.fleet.fleets[fleetId] = {
    ...structuredClone(template),
    id: fleetId,
    name: fleetId === TRADER ? 'Trade Fleet' : 'Guard Fleet',
    shipIds: allIds,
    currentSystemId: systemId,
    commanderId: null,
    cargoHold: {},
    wings: builtWings,
  };
}

function base(): { state: GameState; lowsec: string } {
  const state = structuredClone(createInitialState());
  return { state, lowsec: lowsecWithGroups(state) };
}

function ambushingSeed(state: GameState, fleetId: string, path: string[]): string {
  for (let i = 0; i < 500; i += 1) {
    const key = `seed-${i}`;
    if (resolveLadenAmbushes(state, fleetId, path, { resourceId: 'ferrite', units: 100, unitCost: 10 }, key, NOW).reports.length > 0) return key;
  }
  throw new Error('no ambush in 500 seeds');
}

describe('pirate danger', () => {
  it('is zero in high security and grows with live groups elsewhere, up to a cap', () => {
    const { state, lowsec } = base();
    expect(systemAmbushChance(state, 'home', NOW)).toBe(0);
    const groups = generateNpcGroupsForSystem(state.galaxy.seed, lowsec).length;
    expect(systemAmbushChance(state, lowsec, NOW)).toBeCloseTo(Math.min(AMBUSH_CHANCE_CAP, AMBUSH_CHANCE_PER_GROUP * groups));
  });

  it('drops once a group is killed and waiting to respawn', () => {
    const { state, lowsec } = base();
    const before = systemAmbushChance(state, lowsec, NOW);
    const [first] = generateNpcGroupsForSystem(state.galaxy.seed, lowsec);
    state.galaxy.npcGroupStates[first.id] = { respawnAt: NOW + 3_600_000 };
    expect(systemAmbushChance(state, lowsec, NOW)).toBeLessThan(before);
  });

  it('expects losses on an unguarded path through pirate space, and none with a strong security wing', () => {
    const { state, lowsec } = base();
    expect(pathPirateRisk(state, ['home', lowsec], 0, NOW).lossShare).toBeGreaterThan(0);
    expect(pathPirateRisk(state, ['home', lowsec], 10_000, NOW).lossShare).toBe(0);
    expect(pathPirateRisk(state, ['home'], 0, NOW).systems).toHaveLength(0);
  });
});

describe('ambushes on a loaded leg', () => {
  it('takes a share of cargo from an unguarded fleet without damaging it', () => {
    const { state, lowsec } = base();
    addFleet(state, TRADER, [{ type: 'hauling', hulls: ['hauler'] }], lowsec);
    const key = ambushingSeed(state, TRADER, [lowsec]);
    const result = resolveLadenAmbushes(state, TRADER, [lowsec], { resourceId: 'ferrite', units: 100, unitCost: 10 }, key, NOW);
    expect(result.unitsLost).toBe(Math.floor(100 * AMBUSH_CARGO_LOSS));
    expect(result.reports[0]).toMatchObject({ victory: false, unitsLost: 25, valueLost: 250 });
    expect(result.state.systems.fleet.ships[`${TRADER}-ship-0-0`].hullDamage).toBe(0);
    expect(result.state.systems.fleet.combatLog[0].cargoLost).toEqual({ ferrite: 25 });
  });

  it('lets a strong security wing drive pirates off, keep the cargo and earn the bounty', () => {
    const { state, lowsec } = base();
    addFleet(state, TRADER, [{ type: 'hauling', hulls: ['hauler'] }, { type: 'combat', hulls: Array(12).fill('cruiser') }], lowsec);
    expect(fleetSecurityRating(state, TRADER)).toBeCloseTo(12 * 52);
    const key = ambushingSeed(state, TRADER, [lowsec]);
    const credits = state.resources.credits ?? 0;
    const result = resolveLadenAmbushes(state, TRADER, [lowsec], { resourceId: 'ferrite', units: 100, unitCost: 10 }, key, NOW);
    expect(result.unitsLost).toBe(0);
    expect(result.reports[0].victory).toBe(true);
    expect((result.state.resources.credits ?? 0) - credits).toBe(result.reports[0].bountyEarned);
    expect(Object.keys(result.state.galaxy.npcGroupStates)).toHaveLength(1);
  });
});

describe('outmatched escorts', () => {
  it('let the cargo go without fighting a group they cannot beat, so they take no damage', () => {
    const { state, lowsec } = base();
    addFleet(state, TRADER, [{ type: 'hauling', hulls: ['hauler'] }, { type: 'combat', hulls: ['shuttle'] }], lowsec);
    const key = ambushingSeed(state, TRADER, [lowsec]);
    const result = resolveLadenAmbushes(state, TRADER, [lowsec], { resourceId: 'ferrite', units: 100, unitCost: 10 }, key, NOW);
    expect(result.reports[0].victory).toBe(false);
    expect(result.unitsLost).toBe(25);
    expect(result.state.systems.fleet.ships[`${TRADER}-ship-1-0`].hullDamage).toBe(0);
  });

  it('lose a quarter of a small load on average rather than a whole unit every time', () => {
    const { state, lowsec } = base();
    addFleet(state, TRADER, [{ type: 'hauling', hulls: ['hauler'] }], lowsec);
    const runs = 2000;
    let lost = 0;
    for (let i = 0; i < runs; i += 1) {
      lost += resolveLadenAmbushes(state, TRADER, [lowsec], { resourceId: 'ferrite', units: 2, unitCost: 10 }, `small-${i}`, NOW).unitsLost;
    }
    const share = lost / (runs * 2 * systemAmbushChance(state, lowsec, NOW));
    expect(share).toBeGreaterThan(0.18);
    expect(share).toBeLessThan(0.32);
  });
});

describe('trade routes under pirate pressure', () => {
  it('settles ambushes on arrival, removes the cargo and counts its cost in the run', () => {
    const { state, lowsec } = base();
    addFleet(state, TRADER, [{ type: 'hauling', hulls: ['hauler'] }], lowsec);
    let routeId = '';
    for (let i = 0; i < 500 && !routeId; i += 1) {
      const key = `route-${i}|0`;
      if (resolveLadenAmbushes(state, TRADER, [lowsec], { resourceId: 'ferrite', units: 100, unitCost: 10 }, key, NOW).unitsLost > 0) routeId = `route-${i}`;
    }
    const route: TradeRoute = {
      id: routeId, name: 'Ferrite run', fleetId: TRADER, fromSystemId: 'home', toSystemId: lowsec, resourceId: 'ferrite', amountPerRun: 100,
      enabled: true, inTransit: 100, buyCostForTransit: 1000, lastRunProfit: null, totalRunsCompleted: 0, mode: 'trade', ladenPath: [lowsec],
    };
    state.systems.fleet.tradeRoutes = [route];
    state.resources.ferrite = 100;
    const after = tickTradeRoutes(state, NOW);
    const settled = after.systems.fleet.tradeRoutes[0];
    expect(settled.ladenPath).toBeNull();
    expect(settled.lastAmbush?.victory).toBe(false);
    expect(settled.pirateLossTotal).toBe(250);
    expect(settled.totalRunsCompleted).toBe(1);
    expect(after.resources.ferrite ?? 0).toBe(0);
  });
});

describe('joining as a security wing', () => {
  it('merges a waiting fleet into a stopped fleet in the same system as a security wing', () => {
    const { state } = base();
    addFleet(state, TRADER, [{ type: 'hauling', hulls: ['hauler'] }], 'home');
    addFleet(state, GUARD, [{ type: 'combat', hulls: ['frigate', 'frigate'] }], 'home');
    state.systems.fleet.fleets[GUARD].joinFleetId = TRADER;
    const after = tickFleetJoins(state);
    expect(after.systems.fleet.fleets[GUARD]).toBeUndefined();
    const trader = after.systems.fleet.fleets[TRADER];
    expect(trader.shipIds).toHaveLength(3);
    expect(trader.wings.find(wing => wing.name === SECURITY_WING_NAME)?.type).toBe('combat');
    expect(after.systems.fleet.ships[`${GUARD}-ship-0-0`].fleetId).toBe(TRADER);
    expect(fleetSecurityRating(after, TRADER)).toBeCloseTo(30);
  });

  it('waits while the fleet it joins is in flight, and drops a join whose target is gone', () => {
    const { state } = base();
    addFleet(state, TRADER, [{ type: 'hauling', hulls: ['hauler'] }], 'home');
    addFleet(state, GUARD, [{ type: 'combat', hulls: ['frigate'] }], 'home');
    state.systems.fleet.fleets[GUARD].joinFleetId = TRADER;
    state.systems.fleet.fleets[TRADER].fleetOrder = { destinationSystemId: 'x', route: ['home', 'x'], currentLeg: 0 } as never;
    expect(tickFleetJoins(state).systems.fleet.fleets[GUARD]).toBeDefined();
    delete state.systems.fleet.fleets[TRADER];
    expect(tickFleetJoins(state).systems.fleet.fleets[GUARD].joinFleetId).toBeNull();
  });
});

describe('guard leads', () => {
  it('offers an idle combat fleet as security for a route that crosses pirate space', () => {
    const { state, lowsec } = base();
    addFleet(state, TRADER, [{ type: 'hauling', hulls: ['hauler'] }], 'home');
    addFleet(state, GUARD, [{ type: 'combat', hulls: Array(12).fill('cruiser') }], 'home');
    state.systems.fleet.tradeRoutes = [{
      id: 'r1', name: 'Pirate run', fleetId: TRADER, fromSystemId: 'home', toSystemId: lowsec, resourceId: 'ferrite', amountPerRun: 100,
      enabled: true, inTransit: 0, buyCostForTransit: 50_000, lastRunProfit: null, totalRunsCompleted: 0, mode: 'trade',
    }];
    const lead = selectLeads(state, generateGalaxy(state.galaxy.seed), new Set(), 50).find(candidate => candidate.order.type === 'escort');
    expect(lead?.fleetId).toBe(GUARD);
    expect(lead?.order).toEqual({ type: 'escort', fleetId: GUARD, targetFleetId: TRADER });
    expect(lead?.title).toBe('Guard Trade Fleet');
    expect(lead?.payoff?.unit).toBe('isk-run-saved');
  });
});
