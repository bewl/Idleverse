import { beforeEach, describe, expect, it } from 'vitest';
import type { GameState } from '@/types/game.types';
import { runTick } from '@/game/core/tickRunner';
import { useGameStore } from '@/stores/gameStore';
import { createInitialState } from '@/stores/initialState';
import { generateGalaxy, systemDistance } from '@/game/galaxy/galaxy.gen';
import { getStationInSystem } from '@/game/systems/factions/faction.logic';
import { disbandPlayerFleet } from '@/game/systems/fleet/fleet.logic';
import { cancelFleetGroupOrder } from '@/game/systems/fleet/fleet.orders';
import { freeHoldM3, hireCourier, planFreight, quoteCourier, sellGoodsAt, sendFleetForGoods } from '@/game/systems/market/freight.logic';
import { depositGoods, goodsAt, lotUnits } from '@/game/systems/market/stationGoods';

const GOOD = 'ferrock';

function setup(): { state: GameState; near: string; far: string; fleetId: string } {
  const state = structuredClone(createInitialState());
  state.unlocks['system-market'] = true;
  state.unlocks['system-fleet'] = true;
  state.resources.credits = 1_000_000;
  state.resources[GOOD] = 0;
  const systems = generateGalaxy(state.galaxy.seed);
  const home = systems.find(system => system.id === 'home')!;
  const markets = systems
    .map((system, index) => ({ system, index }))
    .filter(({ system, index }) => system.id !== 'home' && system.security === 'highsec' && getStationInSystem(system, state.galaxy.seed, index)?.services.includes('market'))
    .map(({ system }) => system)
    .sort((a, b) => systemDistance(home, a) - systemDistance(home, b));
  const near = markets[0].id;
  const far = markets[8].id;
  state.galaxy.visitedSystems = { ...state.galaxy.visitedSystems, home: true, [near]: true, [far]: true };
  state.systems.factions.homeStationSystemId = 'home';
  const fleetId = Object.keys(state.systems.fleet.fleets)[0];
  for (const ship of Object.values(state.systems.fleet.ships)) {
    ship.activity = 'idle';
    ship.assignedBeltId = undefined;
  }
  return { state, near, far, fleetId };
}

function run(state: GameState, seconds: number, step = 5): GameState {
  let s = state;
  for (let t = 0; t < seconds; t += step) s = runTick(s, step).newState;
  return s;
}

function runUntilDone(state: GameState, fleetId: string): GameState {
  let s = state;
  for (let i = 0; i < 4000 && s.systems.fleet.fleets[fleetId].freight; i++) s = runTick(s, 5).newState;
  return s;
}

describe('goods at stations', () => {
  beforeEach(() => useGameStore.setState({ state: createInitialState() }));

  it('leaves a remote purchase waiting at the station it was bought from', () => {
    const { state, near } = setup();
    useGameStore.setState({ state });
    expect(useGameStore.getState().buyResourceFromSystem(GOOD, near, 100)).toBe(true);
    const after = useGameStore.getState().state;
    expect(after.resources[GOOD] ?? 0).toBe(0);
    expect(goodsAt(after, near)[GOOD].units).toBe(100);
    expect(goodsAt(after, near)[GOOD].cost).toBe(1_000_000 - after.resources.credits);
  });

  it('puts goods bought at HQ straight into the hangar', () => {
    const { state } = setup();
    useGameStore.setState({ state });
    expect(useGameStore.getState().buyResourceFromSystem(GOOD, 'home', 100)).toBe(true);
    expect(useGameStore.getState().state.resources[GOOD]).toBe(100);
  });

  it('earns nothing from selling goods back where they were bought', () => {
    const { state, near } = setup();
    useGameStore.setState({ state });
    useGameStore.getState().buyResourceFromSystem(GOOD, near, 1000);
    const sold = sellGoodsAt(useGameStore.getState().state, near, GOOD, 1000)!;
    expect(sold.state.resources.credits).toBeLessThanOrEqual(1_000_000);
    expect(goodsAt(sold.state, near)[GOOD]).toBeUndefined();
  });
});

describe('couriers', () => {
  it('charges more for a longer trip', () => {
    const { state, near, far } = setup();
    expect(quoteCourier(state, far, 'home', 10_000)!.fee).toBeGreaterThan(quoteCourier(state, near, 'home', 10_000)!.fee);
  });

  it('takes the fee now and delivers to the chosen system when it arrives', () => {
    const { state, near, far } = setup();
    const stocked = depositGoods(state, near, { [GOOD]: { units: 500, cost: 1000 } });
    const quote = quoteCourier(stocked, near, far, 1000)!;
    const sent = hireCourier(stocked, near, far, [GOOD])!;
    expect(sent.resources.credits).toBe(1_000_000 - quote.fee);
    expect(goodsAt(sent, near)).toEqual({});
    expect(goodsAt(run(sent, Math.max(0, quote.seconds - 10)), far)).toEqual({});
    const arrived = run(sent, quote.seconds + 10);
    expect(goodsAt(arrived, far)[GOOD].units).toBe(500);
    expect(goodsAt(arrived, far)[GOOD].cost).toBeCloseTo(1000 + quote.fee, 5);
    expect(arrived.systems.market.shipments).toEqual([]);
  });

  it('refuses a system never visited and a fee the corporation cannot pay', () => {
    const { state, near } = setup();
    const stocked = depositGoods(state, near, { [GOOD]: { units: 500, cost: 1000 } });
    const unvisited = generateGalaxy(state.galaxy.seed).find(system => !stocked.galaxy.visitedSystems?.[system.id])!;
    expect(hireCourier(stocked, near, unvisited.id, [GOOD])).toBeNull();
    stocked.resources.credits = 0;
    expect(hireCourier(stocked, near, 'home', [GOOD])).toBeNull();
  });
});

describe('fleet pickup', () => {
  it('brings everything home over as many trips as the hold needs', () => {
    const { state, near, fleetId } = setup();
    const hold = Math.floor(freeHoldM3(state, state.systems.fleet.fleets[fleetId]));
    const units = Math.floor(hold * 1.5);
    const stocked = depositGoods(state, near, { [GOOD]: { units, cost: units } });
    expect(planFreight(stocked, fleetId, near, 'home', goodsAt(stocked, near))!.trips).toBe(2);
    const done = runUntilDone(sendFleetForGoods(stocked, fleetId, near, 'home', [GOOD])!, fleetId);
    expect(done.resources[GOOD]).toBeCloseTo(units, 3);
    expect(goodsAt(done, near)).toEqual({});
    expect(done.systems.fleet.fleets[fleetId].currentSystemId).toBe('home');
  });

  it('drops the run when the empty fleet is stopped, leaving the goods where they are', () => {
    const { state, far, fleetId } = setup();
    const stocked = depositGoods(state, far, { [GOOD]: { units: 50, cost: 50 } });
    const sent = sendFleetForGoods(stocked, fleetId, far, 'home', [GOOD])!;
    const stopped = run(cancelFleetGroupOrder(sent, fleetId)!, 5);
    expect(stopped.systems.fleet.fleets[fleetId].freight).toBeNull();
    expect(goodsAt(stopped, far)[GOOD].units).toBe(50);
  });

  it('never loses goods when a loaded fleet is stopped or disbanded', () => {
    const { state, far, fleetId } = setup();
    state.systems.fleet.fleets[fleetId].currentSystemId = far;
    const stocked = depositGoods(state, far, { [GOOD]: { units: 50, cost: 50 } });
    const loaded = sendFleetForGoods(stocked, fleetId, far, 'home', [GOOD])!;
    expect(lotUnits(loaded.systems.fleet.fleets[fleetId].freight!.cargo)).toBe(50);
    expect(goodsAt(loaded, far)).toEqual({});
    const stopped = run(cancelFleetGroupOrder(loaded, fleetId)!, 5);
    expect(goodsAt(stopped, far)[GOOD].units).toBe(50);
    const disbanded = disbandPlayerFleet(loaded, fleetId)!;
    expect(goodsAt(disbanded, far)[GOOD].units).toBe(50);
  });

  it('sends a mining fleet back to its belt afterwards', () => {
    const { state, near, far, fleetId } = setup();
    const fleet = state.systems.fleet.fleets[fleetId];
    const systems = generateGalaxy(state.galaxy.seed);
    const mineAt = [near, far, 'home'].map(id => systems.find(system => system.id === id)!).find(system => system.bodies.some(body => body.beltIds.length > 0))!;
    const goodsIn = mineAt.id === near ? far : near;
    const beltId = mineAt.bodies.flatMap(body => body.beltIds)[0];
    fleet.currentSystemId = mineAt.id;
    for (const shipId of fleet.shipIds) Object.assign(state.systems.fleet.ships[shipId], { systemId: mineAt.id, activity: 'mining', assignedBeltId: beltId });
    const stocked = depositGoods(state, goodsIn, { [GOOD]: { units: 20, cost: 20 } });
    const done = runUntilDone(sendFleetForGoods(stocked, fleetId, goodsIn, mineAt.id === 'home' ? far : 'home', [GOOD])!, fleetId);
    expect(done.systems.fleet.fleets[fleetId].currentSystemId).toBe(mineAt.id);
    expect(fleet.shipIds.some(id => done.systems.fleet.ships[id].activity === 'mining')).toBe(true);
  });
});
