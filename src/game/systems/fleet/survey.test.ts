import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { selectRunningTimers } from '@/game/selectors/runningTimers';
import { scanOdds, selectScans } from '@/game/selectors/scans';
import { buildTickNotifications } from '@/game/notifications/notification.logic';
import { getFleetScanStrength, scanPercentPerSecond } from '@/game/systems/fleet/exploration.logic';
import { signalCycle, tickSiteWork } from '@/game/systems/fleet/sites.logic';
import { signalRules } from '@/game/paths/signal.rules';
import { tickSurveyReports } from '@/game/systems/fleet/survey.logic';
import type { Anomaly, AnomalyType, GameState } from '@/types/game.types';

const NOW = 1_700_000_001_000;
const FLEET = 'fleet-starter';

function scanning(anomalies: (systemId: string) => Anomaly[]): GameState {
  const state = structuredClone(createInitialState());
  state.unlocks['system-exploration'] = true;
  state.unlocks['loot-data-sites'] = true;
  state.lastUpdatedAt = NOW;
  const fleet = state.systems.fleet.fleets[FLEET];
  fleet.isScanning = true;
  fleet.fleetOrder = null;
  fleet.combatOrder = null;
  const systemId = fleet.currentSystemId;
  state.galaxy.anomalies = { [systemId]: anomalies(systemId) };
  state.galaxy.signalCycles = { [systemId]: signalCycle(NOW, signalRules(state, systemId).hours) };
  return state;
}

function signal(systemId: string, type: AnomalyType, patch: Partial<Anomaly> = {}): Anomaly {
  return {
    id: `signal-${type}`, systemId, type, name: `Test ${type}`, signatureRadius: 20, scanProgress: 0, revealed: false, depleted: false,
    bonusExpiresAt: null, linkedSystemId: null, massRemaining: null, expiresAt: null, ...patch,
  };
}

function notices(before: GameState, after: GameState) {
  return buildTickNotifications(before, after, { newState: after, completedManufacturing: {}, completedResearch: [], completedCopies: [], completedReprocessing: [], relievedEvents: [] }, []).entries;
}

function report(state: GameState, now = NOW): GameState {
  return tickSurveyReports(state, generateGalaxy(state.galaxy.seed), now - 1000, now);
}

describe('scan speed', () => {
  it('takes longer on a smaller signature and less time with more strength', () => {
    expect(scanPercentPerSecond(5, 10)).toBeLessThan(scanPercentPerSecond(5, 60));
    expect(scanPercentPerSecond(10, 20)).toBeCloseTo(scanPercentPerSecond(5, 20) * 2);
  });

  it('gives a scanner module its share of the hull\'s own strength', () => {
    const state = scanning(() => []);
    const fleet = state.systems.fleet.fleets[FLEET];
    fleet.shipIds = fleet.shipIds.slice(0, 1);
    fleet.wings = fleet.wings.map(wing => ({ ...wing, shipIds: wing.shipIds.filter(id => fleet.shipIds.includes(id)) }));
    const ship = state.systems.fleet.ships[fleet.shipIds[0]];
    ship.fittedModules = { high: [], mid: [], low: [] };
    const bare = getFleetScanStrength(state, fleet);
    ship.fittedModules = { high: [], mid: ['scan-pinpointing-i'], low: [] };
    expect(getFleetScanStrength(state, fleet) / bare).toBeCloseTo(1.2);
  });
});

describe('a scan in progress', () => {
  it('shows the slowest signal\'s time left and progress, under Running too', () => {
    const state = scanning(id => [signal(id, 'data-site', { scanProgress: 40 }), signal(id, 'ore-pocket', { signatureRadius: 60, scanProgress: 40 })]);
    const [scan] = selectScans(state, NOW);
    const strength = getFleetScanStrength(state, state.systems.fleet.fleets[FLEET]);
    expect(scan.signals).toBe(2);
    expect(scan.progress).toBeCloseTo(0.4);
    expect(scan.remainingSeconds).toBeCloseTo(60 / scanPercentPerSecond(strength, 20));

    const timer = selectRunningTimers(state, NOW).find(candidate => candidate.kind === 'scan')!;
    expect(timer.systemId).toBe(scan.systemId);
    expect(timer.detail).toBe('2 signals');
    expect(timer.label).toContain(scan.systemName);
    expect(timer.remainingSeconds).toBeCloseTo(scan.remainingSeconds);
  });

  it('counts down to fresh signals once nothing is left', () => {
    const timer = selectRunningTimers(scanning(() => []), NOW).find(candidate => candidate.kind === 'scan')!;
    expect(timer.detail).toBe('new signals in');
    expect(timer.remainingSeconds).toBeGreaterThan(0);
  });

  it('is not listed for a fleet that is not scanning', () => {
    const state = scanning(() => []);
    state.systems.fleet.fleets[FLEET].isScanning = false;
    expect(selectScans(state, NOW)).toEqual([]);
  });
});

describe('scan reports', () => {
  it('reports an empty system once, and says so in one notice', () => {
    const before = scanning(() => []);
    const after = report(before);
    const [entry] = after.systems.fleet.surveyReports!;
    expect(entry).toMatchObject({ fleetId: FLEET, worked: [], left: [], signals: 0 });
    expect(report(after, NOW + 1000)).toBe(after);
    const found = notices(before, after).filter(notice => notice.category === 'exploration');
    expect(found).toHaveLength(1);
    expect(found[0].title).toBe(`${entry.systemName}: no signals`);
  });

  it('waits while a signal is still hidden', () => {
    const after = report(scanning(id => [signal(id, 'data-site', { scanProgress: 50 })]));
    expect(after.systems.fleet.surveyReports ?? []).toEqual([]);
  });

  it('adds up what was worked and names what was left, in one notice', () => {
    const before = scanning(id => [signal(id, 'data-site', { revealed: true, scanProgress: 100 }), signal(id, 'relic-site', { revealed: true, scanProgress: 100 })]);
    const after = report(tickSiteWork(before, NOW));
    const [entry] = after.systems.fleet.surveyReports!;
    expect(entry.worked).toEqual(['data-site']);
    expect(entry.left).toEqual(['relic-site']);
    expect(Object.values(entry.loot).reduce((sum, units) => sum + units, 0)).toBeGreaterThan(0);
    const found = notices(before, after).filter(notice => notice.category === 'exploration');
    expect(found).toHaveLength(1);
    expect(found[0].title).toBe(`${entry.systemName}: 1 archive, 1 ruin`);
    expect(found[0].body).toMatch(/\+\d+ research cores?, worth .*mk\. 1 ruin needs the Ruins licence\./);
  });
});

describe('the odds of a scan', () => {
  it('rise when the fleet can work more kinds of site', () => {
    const state = scanning(() => []);
    const fleet = state.systems.fleet.fleets[FLEET];
    const system = generateGalaxy(state.galaxy.seed).find(candidate => candidate.security === 'lowsec')!;
    const odds = scanOdds(state, fleet, system);
    const more = scanOdds({ ...state, unlocks: { ...state.unlocks, 'loot-relic-sites': true } }, fleet, system);
    expect(odds.chance).toBeGreaterThan(0);
    expect(odds.chance).toBeLessThan(1);
    expect(more.chance).toBeGreaterThan(odds.chance);
    expect(more.worth).toBeGreaterThan(odds.worth);
    expect(odds.seconds).toBeGreaterThan(0);
  });
});
