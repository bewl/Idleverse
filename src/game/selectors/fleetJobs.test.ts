import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { FLEET_JOB_ORDER, NET_MINE_LABEL, fleetOreIncomePerHour, jobCost, selectFleetJobs } from '@/game/selectors/fleetJobs';
import { selectSystemDecision } from '@/game/selectors/systemDecision';
import { sendFleetToMine, tickArrivalTasks } from '@/game/systems/fleet/arrival.logic';
import type { GameState } from '@/types/game.types';

const FLEET = 'fleet-starter';
const WING = 'wing-starter-mining';

function fresh(): GameState {
  return structuredClone(createInitialState());
}

function withHaulers(state: GameState): GameState {
  const fleet = state.systems.fleet.fleets[FLEET];
  fleet.wings.push({ ...fleet.wings[0], id: 'wing-test-hauling', name: 'Haulers', type: 'hauling', shipIds: ['ship-test-hauler'], cargoHold: {}, isDispatched: false });
  return state;
}

describe('fleet jobs', () => {
  it('lists every job for a fleet in a fixed order, with locks that say why', () => {
    const state = fresh();
    const jobs = selectFleetJobs(state, generateGalaxy(state.galaxy.seed), FLEET);
    expect(jobs.map(job => job.kind)).toEqual(FLEET_JOB_ORDER);
    const trade = jobs.find(job => job.kind === 'trade')!;
    expect(trade.options).toHaveLength(0);
    expect(trade.locked).toMatch(/Trade routes licence/);
    expect(trade.lockedShort).toBeTruthy();
  });

  it('offers other belts to mine, best first, each with a mineAt order for the fleet and a payoff', () => {
    const state = fresh();
    const mine = selectFleetJobs(state, generateGalaxy(state.galaxy.seed), FLEET).find(job => job.kind === 'mine')!;
    expect(mine.options.length).toBeGreaterThan(0);
    const currentBelt = state.systems.fleet.ships[state.systems.fleet.fleets[FLEET].shipIds[0]].assignedBeltId;
    for (const option of mine.options) {
      expect(option.order.type).toBe('mineAt');
      if (option.order.type !== 'mineAt') continue;
      expect(option.order.fleetId).toBe(FLEET);
      expect(option.payoff?.unit).toBe('ore-hour');
      expect(option.payoff!.amount).toBeGreaterThan(0);
      expect(option.order.systemId !== state.systems.fleet.fleets[FLEET].currentSystemId || option.order.beltId !== currentBelt).toBe(true);
    }
  });

  it('says what a new job stops: the belt the fleet mines now', () => {
    const state = fresh();
    const fleet = state.systems.fleet.fleets[FLEET];
    expect(jobCost(state, FLEET, 'trade', fleet.currentSystemId)).toMatch(/^Stops: mining /);
  });

  it('values the ore a mining fleet pulls at HQ prices', () => {
    expect(fleetOreIncomePerHour(fresh(), FLEET)).toBeGreaterThan(0);
  });
});

describe('send a fleet to mine elsewhere', () => {
  it('flies the fleet there and starts the wing on the belt once it arrives', () => {
    const state = fresh();
    const option = selectFleetJobs(state, generateGalaxy(state.galaxy.seed), FLEET)
      .find(job => job.kind === 'mine')!.options
      .find(candidate => candidate.systemId !== state.systems.fleet.fleets[FLEET].currentSystemId);
    if (!option || option.order.type !== 'mineAt') throw new Error('expected a remote mine option');
    const { beltId, systemId } = option.order;

    const sent = sendFleetToMine(state, FLEET, WING, beltId, systemId);
    expect(sent).not.toBeNull();
    const moving = sent!.systems.fleet.fleets[FLEET];
    expect(moving.fleetOrder?.destinationSystemId).toBe(systemId);
    expect(moving.arrivalTask).toEqual({ type: 'mine', systemId, wingId: WING, beltId });

    const arrived = structuredClone(sent!);
    const fleet = arrived.systems.fleet.fleets[FLEET];
    fleet.fleetOrder = null;
    fleet.currentSystemId = systemId;
    for (const shipId of fleet.shipIds) arrived.systems.fleet.ships[shipId].systemId = systemId;

    const after = tickArrivalTasks(arrived);
    expect(after.systems.fleet.fleets[FLEET].arrivalTask).toBeUndefined();
    for (const shipId of after.systems.fleet.fleets[FLEET].shipIds) {
      expect(after.systems.fleet.ships[shipId].assignedBeltId).toBe(beltId);
    }
  });

  it('drops the task when the fleet is sent somewhere else on the way', () => {
    const state = fresh();
    const option = selectFleetJobs(state, generateGalaxy(state.galaxy.seed), FLEET)
      .find(job => job.kind === 'mine')!.options
      .find(candidate => candidate.systemId !== state.systems.fleet.fleets[FLEET].currentSystemId);
    if (!option || option.order.type !== 'mineAt') throw new Error('expected a remote mine option');
    const sent = structuredClone(sendFleetToMine(state, FLEET, WING, option.order.beltId, option.order.systemId)!);
    sent.systems.fleet.fleets[FLEET].fleetOrder!.destinationSystemId = 'somewhere-else';
    expect(tickArrivalTasks(sent).systems.fleet.fleets[FLEET].arrivalTask).toBeUndefined();
  });
});

describe('system decision', () => {
  it('counts haul trips: a richer belt away from HQ can earn less than mining at HQ without haulers', () => {
    const state = fresh();
    const systems = generateGalaxy(state.galaxy.seed);
    const remote = selectFleetJobs(state, systems, FLEET).find(job => job.kind === 'mine')!.options
      .find(candidate => candidate.systemId !== state.systems.fleet.fleets[FLEET].currentSystemId)!;
    const row = (label: string) => remote.compare!.find(candidate => candidate.label === label)!;
    expect(row('mk/h while mining').next as number).toBeGreaterThan(row('mk/h while mining').now as number);
    expect(row(NET_MINE_LABEL).next as number).toBeLessThan(row('mk/h while mining').next as number);
    expect(row('Trip to HQ').now).toBe(0);
  });

  it('suggests a richer remote belt once a hauling wing keeps the miners working, with the fleet, its trip and what it stops', () => {
    const state = withHaulers(fresh());
    const systems = generateGalaxy(state.galaxy.seed);
    const best = selectFleetJobs(state, systems, FLEET).find(job => job.kind === 'mine')!.options
      .find(candidate => candidate.systemId !== state.systems.fleet.fleets[FLEET].currentSystemId)!;
    const decision = selectSystemDecision(state, systems, best.systemId)!;
    const row = decision.doHere.find(candidate => candidate.kind === 'mine' && !candidate.locked);
    expect(row).toBeDefined();
    expect(row!.fleetId).toBe(FLEET);
    expect(row!.travelSeconds).toBeGreaterThan(0);
    expect(row!.cost).toMatch(/^Stops: mining /);
    expect(decision.fromHq?.hops).toBeGreaterThan(0);
  });

  it('only suggests belts that earn more after haul trips than the fleet does now', () => {
    for (const state of [fresh(), withHaulers(fresh())]) {
      const systems = generateGalaxy(state.galaxy.seed);
      const mine = selectFleetJobs(state, systems, FLEET).find(job => job.kind === 'mine')!;
      for (const systemId of new Set([state.systems.fleet.fleets[FLEET].currentSystemId, ...mine.options.map(option => option.systemId)])) {
        const decision = selectSystemDecision(state, systems, systemId)!;
        for (const row of decision.doHere.filter(candidate => candidate.kind === 'mine')) {
          expect(row.locked).toBeNull();
          const net = row.compare.find(candidate => candidate.label === NET_MINE_LABEL)!;
          expect(net.next as number).toBeGreaterThan(net.now as number);
        }
      }
    }
  });

  it('tags market rows against HQ prices', () => {
    const state = fresh();
    const systems = generateGalaxy(state.galaxy.seed);
    const hq = state.systems.factions.homeStationSystemId!;
    const decision = selectSystemDecision(state, systems, hq)!;
    expect(decision.isHq).toBe(true);
    for (const row of decision.market) expect(row.tag).toBe('same');
  });
});
