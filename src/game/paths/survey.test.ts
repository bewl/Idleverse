import { describe, expect, it } from 'vitest';
import type { GameState } from '@/types/game.types';
import { afterHours, firstFleet, rankedCorp, withCruisers } from '@/game/paths/testing';
import { chainSiteId, dropChain, followChains, openChains } from '@/game/paths/chains';
import { chartKey, finishedCharts, sendToChart, settleChart, starCharts } from '@/game/paths/charts';
import { expeditionHours, forecastExpedition, openExpeditions, startExpedition, turnBack } from '@/game/paths/expeditions';
import { baseSystemId, systemOf } from '@/game/paths/places';
import { pathCount } from '@/game/paths/ranks';
import { siteLoot } from '@/game/systems/fleet/sites.logic';
import { issueFleetGroupOrder } from '@/game/systems/fleet/fleet.orders';

const explorer = (rank: number) => rankedCorp('explorer', { explorer: rank });

function startedChain(state: GameState): GameState {
  for (let i = 0; i < 60; i++) {
    const result = followChains(state, [{ id: `site-${i}`, systemId: baseSystemId(state) }], state.lastUpdatedAt).state;
    if (openChains(result).length > 0) return result;
  }
  throw new Error('no chain');
}

describe('site chains', () => {
  it('start from worked sites from rank 2 and lead from site to site', () => {
    const none = Array.from({ length: 60 }, (_, i) => ({ id: `site-${i}`, systemId: baseSystemId(explorer(1)) }));
    expect(openChains(followChains(explorer(1), none, 0).state)).toEqual([]);
    let state = startedChain(explorer(2));
    const { steps } = openChains(state)[0];
    expect(steps).toBeGreaterThanOrEqual(3);
    const credits = state.resources.credits;
    for (let step = 1; step <= steps; step++) {
      const chain = openChains(state)[0];
      const site = state.galaxy.anomalies[chain.systemId].find(entry => entry.id === chainSiteId(chain))!;
      expect(site.revealed).toBe(true);
      expect(site.lootScale).toBeGreaterThanOrEqual(step === 1 ? 1 : 1.75);
      state = followChains(state, [{ id: site.id, systemId: chain.systemId }], state.lastUpdatedAt).state;
    }
    expect(openChains(state)).toEqual([]);
    expect(pathCount(state, 'chainsFinished')).toBe(1);
    expect(state.resources.credits).toBeGreaterThan(credits);
  });

  it('pay more at later sites and can be left', () => {
    const state = startedChain(explorer(2));
    const chain = openChains(state)[0];
    const site = state.galaxy.anomalies[chain.systemId].find(entry => entry.id === chainSiteId(chain))!;
    const fleet = state.systems.fleet.fleets[firstFleet(state)];
    const worth = (scale: number) => Object.values(siteLoot(state, fleet, { ...site, lootScale: scale }, 'highsec').goods).reduce((sum, amount) => sum + amount, 0);
    expect(worth(3)).toBeGreaterThan(worth(1));
    const left = dropChain(state, chain.id)!;
    expect(openChains(left)).toEqual([]);
    expect(left.galaxy.anomalies[chain.systemId].some(entry => entry.id === site.id)).toBe(false);
  });
});

describe('star charts', () => {
  it('finish when every system is charted, then sell or stay, once', () => {
    const state = explorer(3);
    const target = starCharts(state).find(chart => chart.charted < chart.systems.length)!;
    expect(finishedCharts(state).some(chart => chart.key === target.key)).toBe(false);
    const visitedSystems = { ...state.galaxy.visitedSystems };
    for (const system of target.systems) visitedSystems[system.id] = true;
    const charted = { ...state, galaxy: { ...state.galaxy, visitedSystems } };
    const sold = settleChart(charted, target.key, 'sold')!;
    expect(sold.resources.credits - charted.resources.credits).toBe(target.price);
    expect(settleChart(sold, target.key, 'kept')).toBeNull();
    expect(pathCount(settleChart(charted, target.key, 'kept')!, 'chartsDone')).toBe(pathCount(charted, 'chartsDone') + 1);
  });

  it('count the system the corporation is in, charted or not', () => {
    const state = rankedCorp('explorer', { explorer: 3 });
    const chart = starCharts(state).find(entry => entry.charted < entry.systems.length)!;
    const missing = chart.systems.find(system => !state.galaxy.visitedSystems[system.id])!;
    const there = { ...state, galaxy: { ...state.galaxy, currentSystemId: missing.id } };
    expect(starCharts(there).find(entry => entry.key === chart.key)!.charted).toBe(chart.charted + 1);
    expect(starCharts(state).find(entry => entry.key === chart.key)!.charted).toBe(chart.charted);
  });

  it('are filled in by a fleet sent to chart them', () => {
    const state = explorer(3);
    const home = chartKey(systemOf(state.galaxy.seed, baseSystemId(state))!);
    const target = starCharts(state).filter(chart => chart.charted < chart.systems.length && chart.key !== home)[0];
    const later = afterHours(sendToChart(state, firstFleet(state), target.key)!, 3);
    expect(starCharts(later).find(chart => chart.key === target.key)!.charted).toBeGreaterThan(target.charted);
  });
});

describe('expeditions', () => {
  const withDoor = (state: GameState): { state: GameState; door: string } => {
    const door = state.systems.fleet.fleets[firstFleet(state)].currentSystemId;
    const wormhole = { id: 'hole', systemId: door, type: 'wormhole' as const, name: 'Hole', signatureRadius: 10, scanProgress: 100, revealed: true, depleted: false, bonusExpiresAt: null, linkedSystemId: null, massRemaining: 10, expiresAt: null };
    return { door, state: { ...state, galaxy: { ...state.galaxy, anomalies: { ...state.galaxy.anomalies, [door]: [wormhole] } } } };
  };

  it('keep the fleet away, then bring home what they found', () => {
    const { state, door } = withDoor(withCruisers(explorer(4), 8));
    const id = firstFleet(state);
    expect(startExpedition(explorer(3), firstFleet(explorer(3)), door, 1, 0)).toBeNull();
    const away = startExpedition(state, id, door, 3, 1)!;
    expect(away.resources.credits).toBe(state.resources.credits - 120_000);
    expect(issueFleetGroupOrder(away, id, 'home') ?? issueFleetGroupOrder(away, id, 'sys-1')).toBeNull();
    const back = afterHours(away, expeditionHours(3) + 1, 600);
    expect(openExpeditions(back)).toEqual([]);
    expect(back.systems.fleet.fleets[id].awayUntil).toBeUndefined();
    expect(pathCount(back, 'deepExpeditions')).toBe(1);
    expect(back.resources.credits).toBeGreaterThan(away.resources.credits + 1_000_000);
  });

  it('forecast less damage with supplies, and can turn back early', () => {
    const { state, door } = withDoor(withCruisers(explorer(4), 3));
    const id = firstFleet(state);
    const fleet = state.systems.fleet.fleets[id];
    expect(forecastExpedition(state, fleet, 2, 2).damage).toBeLessThan(forecastExpedition(state, fleet, 2, 0).damage);
    const out = afterHours(startExpedition(state, id, door, 2, 0)!, 10, 600);
    const [trip] = openExpeditions(out);
    expect(trip.reached).toBe(1);
    const turned = turnBack(out, trip.id)!;
    expect(openExpeditions(turned)[0].returnsAt).toBeLessThan(trip.returnsAt);
    expect(turnBack(turned, trip.id)).toBeNull();
  });
});
