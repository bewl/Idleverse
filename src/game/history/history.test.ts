import { describe, expect, it } from 'vitest';
import type { GameState } from '@/types/game.types';
import type { HistoryBucket } from '@/types/history.types';
import { afterHours, firstFleet, rankedCorp, withCruisers } from '@/game/paths/testing';
import { FOCUS_IDS } from '@/game/focus/focus.config';
import { runTick } from '@/game/core/tickRunner';
import { processOfflineProgress } from '@/game/offline/offlineCalc';
import { computeNetWorth, netWorthParts } from '@/game/selectors/hq';
import { EVENTS_KEPT, RUNS_KEPT, historyOf, noteEvents, noteFights, noteIsk, noteRun, payIsk, saleSource } from '@/game/history/ledger';
import { noteTime, payWages } from '@/game/history/history.tick';
import { amountsIn, costsOf, incomeOf, iskIn, stepsIn, windowBefore, worthTotal } from '@/game/history/window';

const HOUR = 3_600_000;
const total = (buckets: readonly HistoryBucket[]) => buckets.flatMap(bucket => Object.values(bucket.io)).reduce((sum, value) => sum + (value ?? 0), 0);

function paidPilots(state: GameState, perDay: number): GameState {
  const pilots = Object.fromEntries(Object.entries(state.systems.fleet.pilots).map(([id, pilot]) => [id, { ...pilot, payrollPerDay: perDay }]));
  return { ...state, systems: { ...state.systems, fleet: { ...state.systems.fleet, pilots } } };
}

function working(focus: (typeof FOCUS_IDS)[number]): GameState {
  const base = paidPilots(withCruisers(rankedCorp(focus, { [focus]: 2 }), 4), 3000);
  const id = firstFleet(base);
  const fleet = { ...base.systems.fleet.fleets[id], combatOrder: { type: 'patrol' as const, lastCombatAt: 0, anchorSystemId: base.systems.fleet.fleets[id].currentSystemId } };
  return { ...base, history: undefined, systems: { ...base.systems, fleet: { ...base.systems.fleet, fleets: { ...base.systems.fleet.fleets, [id]: fleet } } } };
}

describe('recorded marks', () => {
  it.each(FOCUS_IDS)('equals the real change for a %s', focus => {
    const start = working(focus);
    const end = afterHours(start, 26);
    const history = historyOf(end);
    expect(total([...history.days, history.open])).toBeCloseTo(end.resources.credits - start.resources.credits, 0);
    expect(history.days.every(day => day.io.other === undefined)).toBe(true);
    expect(total(history.hours)).toBeCloseTo(total(history.days), 0);
  });

  it('is the same live and away', () => {
    const start = working('mercenary');
    const live = afterHours(start, 3);
    const away = processOfflineProgress(start, start.lastUpdatedAt + 3 * HOUR).newState;
    expect(historyOf(away).hours.map(hour => hour.io)).toEqual(historyOf(live).hours.map(hour => hour.io));
  });

  it('finds marks that moved without a source', () => {
    const start = afterHours(rankedCorp('trader', {}), 0.1);
    const gifted = { ...start, resources: { ...start.resources, credits: start.resources.credits + 777 } };
    expect(historyOf(afterHours(gifted, 0.2)).days[0].io.other).toBeCloseTo(777, 0);
  });

  it('counts sales by what was sold', () => {
    expect(saleSource('ferrock')).toBe('mining');
    expect(saleSource('ferrite')).toBe('mining');
    expect(saleSource('hull-plate')).toBe('industry');
  });
});

describe('wages', () => {
  it('are taken by the day and stop at zero', () => {
    const state = paidPilots(rankedCorp('trader', {}), 4800);
    const count = Object.keys(state.systems.fleet.pilots).length;
    expect(state.resources.credits - payWages(state, 86_400).resources.credits).toBeCloseTo(4800 * count);
    const poor = { ...state, resources: { ...state.resources, credits: 10 } };
    expect(payWages(poor, 86_400).resources.credits).toBe(0);
    expect(payWages({ ...poor, resources: { ...poor.resources, credits: 0 } }, 60).resources.credits).toBe(0);
  });
});

describe('readings', () => {
  const end = afterHours(working('mercenary'), 26);
  const day = { from: end.lastUpdatedAt - 24 * HOUR, to: end.lastUpdatedAt };

  it('split net worth into parts that add up', () => {
    expect(worthTotal(netWorthParts(end))).toBeCloseTo(computeNetWorth(end));
    expect(historyOf(end).fine.length).toBeGreaterThan(280);
  });

  it('add up the same however they are cut', () => {
    const io = iskIn(end, day);
    const net = incomeOf(io) - costsOf(io);
    const steps = stepsIn(end, day, 12, bucket => [incomeOf(bucket.io) - costsOf(bucket.io)]);
    expect(steps.reduce((sum, step) => sum + step.values[0], 0)).toBeCloseTo(net, 0);
    expect(steps.length).toBeLessThanOrEqual(12);
  });

  it('keep amounts by fleet', () => {
    const amounts = amountsIn(end, { from: end.lastUpdatedAt - 48 * HOUR, to: end.lastUpdatedAt });
    expect(amounts[`f:${firstFleet(end)}`]).toBeCloseTo(historyOf(end).days.reduce((sum, bucket) => sum + (bucket.io.bounties ?? 0), 0) + (historyOf(end).open.io.bounties ?? 0), 0);
  });

  it('have a period before only when it is on record', () => {
    expect(windowBefore(end, day)).toBeNull();
    expect(windowBefore(end, { from: end.lastUpdatedAt - HOUR, to: end.lastUpdatedAt })).not.toBeNull();
  });

  it('count every run and fight, also those no longer listed', () => {
    const run = { routeId: 'r1', route: 'Route', fleetId: 'f1', fleet: 'Fleet', resourceId: 'ferrock', fromSystemId: 'a', toSystemId: 'b', units: 1, cost: 1, income: 2, startedAt: 0, endedAt: 0, unitsLost: 0, mode: 'trade' as const };
    let state = rankedCorp('trader', {});
    for (let index = 0; index < RUNS_KEPT + 20; index++) state = noteRun(state, run);
    expect(historyOf(state).runs).toHaveLength(RUNS_KEPT);
    expect(historyOf(state).open.by?.['n:r1']).toBe(RUNS_KEPT + 20);
    const fight = { id: 'x', at: 0, fleetId: 'f1', fleet: 'Fleet', systemId: 'a', enemy: 'Raiders', won: true, bounty: 5, damage: 1, unitsLost: 0 };
    const by = historyOf(noteFights(state, [fight, fight, { ...fight, won: false }])).open.by ?? {};
    expect([by['v:f1'], by['d:f1']]).toEqual([2, 1]);
  });

  it('drop everyday news before a rank', () => {
    let state = noteEvents(rankedCorp('explorer', {}), [{ at: 1, kind: 'rank', tone: 'good', title: 'Rank 2' }]);
    for (let index = 0; index < EVENTS_KEPT + 50; index++) state = noteEvents(state, [{ at: 2 + index, kind: 'discovery', tone: 'good', title: `Site ${index}` }]);
    const { events } = historyOf(state);
    expect(events).toHaveLength(EVENTS_KEPT);
    expect(events.filter(event => event.title === 'Rank 2')).toHaveLength(1);
    expect(events[events.length - 1].title).toBe(`Site ${EVENTS_KEPT + 49}`);
    expect(events.some(event => event.title === 'Site 0')).toBe(false);
  });

  it('stay small for a large corporation', () => {
    let state = rankedCorp('trader', {});
    const text = 'x'.repeat(40);
    for (let hour = 0; hour < 24 * 15; hour++) {
      state = { ...state, lastUpdatedAt: state.lastUpdatedAt + HOUR };
      for (let index = 0; index < 15; index++) state = noteIsk(state, 'trade', 12_345 + index, { fleetId: `fleet-mxwddaio-n${index}`, routeId: `route-mxwddaio-${index}`, systemId: `sys-${1000 + index}` });
      state = { ...payIsk(state, 'wages', -100), systems: state.systems };
      state = runTick(state, 1).newState;
    }
    const history = historyOf(state);
    const run = { id: 'run-10000', routeId: 'route-mxwddaio-1', route: text, fleetId: 'fleet-mxwddaio-n1', fleet: 'Trade Fleet 2', resourceId: 'condenser-coil', fromSystemId: 'sys-1000', toSystemId: 'sys-1001', units: 1000, cost: 100_000, income: 120_000, startedAt: 1_797_926_400_000, endedAt: 1_797_926_400_000, unitsLost: 0, mode: 'trade' };
    const full = { ...history, runs: Array(RUNS_KEPT).fill(run) };
    expect(JSON.stringify(full).length).toBeLessThan(400_000);
  });
});

describe('fleet time', () => {
  it('counts flying with cargo as work and flying empty apart', () => {
    const base = rankedCorp('trader', {});
    const id = firstFleet(base);
    const fleet = { ...base.systems.fleet.fleets[id], combatOrder: null, wings: [], cargoHold: {} };
    const route = Object.keys(base.galaxy.visitedSystems).slice(0, 2);
    const flying = { ...fleet, fleetOrder: { type: 'transit' as const, destinationSystemId: route[1], route, currentLeg: 0, pauseReason: null, legDepartedAt: base.lastUpdatedAt, legDurationSeconds: 600, securityFilter: 'shortest' as const, pauseOnArrival: false } };
    const spentBy = (changed: typeof fleet) => historyOf(noteTime({ ...base, history: undefined, systems: { ...base.systems, fleet: { ...base.systems.fleet, fleets: { [id]: changed } } } } as GameState, 60)).open.by ?? {};
    expect(spentBy(flying)[`t:${id}`]).toBe(60);
    expect(spentBy({ ...flying, cargoHold: { ferrock: 5 } })[`w:${id}`]).toBe(60);
    expect(Object.keys(spentBy(fleet)).filter(key => key.endsWith(id))).toEqual([]);
  });
});

describe('fleets that reinforce', () => {
  it('follow a fleet that has stopped, so neither waits forever', () => {
    const base = rankedCorp('mercenary', {});
    const id = firstFleet(base);
    const fleet = base.systems.fleet.fleets[id];
    const shipId = 'ship-late';
    const model = base.systems.fleet.ships[fleet.shipIds[0]];
    const elsewhere = Object.keys(base.galaxy.visitedSystems).find(system => system !== fleet.currentSystemId)!;
    const state: GameState = {
      ...base,
      systems: { ...base.systems, fleet: { ...base.systems.fleet, ships: { ...base.systems.fleet.ships, [shipId]: { ...model, id: shipId, fleetId: 'late', assignedPilotId: null } }, fleets: { [id]: { ...fleet, combatOrder: null, isScanning: false }, late: { ...fleet, id: 'late', name: 'Late', shipIds: [shipId], wings: [], currentSystemId: elsewhere, joinFleetId: id } } } },
    };
    const after = afterHours(state, 4).systems.fleet.fleets;
    expect(after.late?.joinFleetId ?? null).toBeNull();
  });
});
