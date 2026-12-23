import { describe, expect, it } from 'vitest';
import type { GameState, TradeRoute } from '@/types/game.types';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { aboardUnits, spareUnits } from '@/game/paths/bound';
import { openContracts } from '@/game/paths/contract.rules';
import { acceptContract, contractOffers, supplyRuns, supplySource } from '@/game/paths/contracts';
import { MAX_DEPTH, NULL_DEPTH, expeditionStrength, forecastExpedition, strengthFor } from '@/game/paths/expeditions';
import { FLEETS_PER_PATH, fleetSlots } from '@/game/paths/focuses';
import { pathCount } from '@/game/paths/ranks';
import { afterHours, firstFleet, rankedCorp, withCruisers } from '@/game/paths/testing';
import { routeGrowthLeads } from '@/game/selectors/focusLeads';
import { selectMarketListings } from '@/game/selectors/market';
import { tickMarket } from '@/game/systems/market/market.logic';
import { useGameStore } from '@/stores/gameStore';

const withAutoSell = (state: GameState, resourceId: string): GameState => ({
  ...state, systems: { ...state.systems, market: { ...state.systems.market, autoSell: { ...state.systems.market.autoSell, [resourceId]: { enabled: true, threshold: 0 } } } },
});

function onSupply(): { state: GameState; good: string } {
  const base = rankedCorp('trader', { trader: 3 });
  const offer = contractOffers(base).find(entry => entry.kind === 'supply')!;
  const taken = acceptContract(base, offer.id, firstFleet(base))!;
  return { good: offer.resourceId!, state: { ...taken, paths: { ...taken.paths!, contracts: [{ ...openContracts(taken)[0], units: 40 }] } } };
}

describe('cargo aboard a trade fleet', () => {
  it('is not sold by auto-sell or listed as stock', () => {
    const base = rankedCorp('trader', {});
    const route = { id: 'r', name: 'r', fleetId: firstFleet(base), fromSystemId: 'a', toSystemId: 'b', resourceId: 'platonite', amountPerRun: 100, enabled: true, inTransit: 100, buyCostForTransit: 1, lastRunProfit: null, totalRunsCompleted: 0 } as TradeRoute;
    const loaded = withAutoSell({ ...base, resources: { ...base.resources, platonite: 130 }, systems: { ...base.systems, fleet: { ...base.systems.fleet, tradeRoutes: [route] } } }, 'platonite');
    expect(aboardUnits(loaded, 'platonite')).toBe(100);
    expect(spareUnits(loaded, 'platonite')).toBe(30);
    expect(tickMarket(loaded, 1).resourcesSold.platonite).toBe(30);
    expect(selectMarketListings(loaded).find(listing => listing.resourceId === 'platonite')?.stock).toBe(30);
  });

  it('reaches the buyer of a supply contract while auto-sell is on for the good', () => {
    const { state, good } = onSupply();
    expect(pathCount(afterHours(withAutoSell(state, good), 10), 'supplyFilled')).toBe(1);
  });
});

describe('a contract delivery route', () => {
  it('keeps its cargo: no better run is suggested, and it cannot be changed', () => {
    const { state } = onSupply();
    const [route] = state.systems.fleet.tradeRoutes!;
    expect(routeGrowthLeads(state, generateGalaxy(state.galaxy.seed))).toEqual([]);
    useGameStore.setState({ state });
    expect(useGameStore.getState().changeTradeRoute(route.id, { name: 'Other', toSystemId: route.fromSystemId, resourceId: 'ferrock', amountPerRun: 1 })).toBe(false);
  });

  it('is timed for the whole order', () => {
    const base = rankedCorp('trader', { trader: 3 });
    const offer = contractOffers(base).find(entry => entry.kind === 'supply')!;
    const source = supplySource(base, offer)!;
    const one = supplyRuns(base, { ...offer, units: 1 }, source.systemId, firstFleet(base))!;
    const many = supplyRuns(base, { ...offer, units: one.perRun * 3 }, source.systemId, firstFleet(base))!;
    expect(one.runs).toBe(1);
    expect(many.runs).toBe(3);
    expect(many.hours).toBeGreaterThan(one.hours);
  });
});

describe('fleets for several paths', () => {
  it('gain two slots with each path at rank 3', () => {
    const base = fleetSlots(rankedCorp('trader', {}));
    expect(fleetSlots(rankedCorp('trader', { trader: 3 }))).toBe(base + FLEETS_PER_PATH);
    expect(fleetSlots(rankedCorp('trader', { trader: 3, explorer: 3, mercenary: 3, industrialist: 3 }))).toBe(base + FLEETS_PER_PATH * 4);
  });

  it('stop scanning once told to join another fleet', () => {
    const base = rankedCorp('explorer', {});
    const id = firstFleet(base);
    const fleet = base.systems.fleet.fleets[id];
    useGameStore.setState({ state: { ...base, systems: { ...base.systems, fleet: { ...base.systems.fleet, fleets: { [id]: { ...fleet, isScanning: true, surveyAnchorId: fleet.currentSystemId }, other: { ...fleet, id: 'other', name: 'Other' } } } } } });
    expect(useGameStore.getState().sendFleetToJoin(id, 'other')).toBe(true);
    const joined = useGameStore.getState().state.systems.fleet.fleets[id];
    expect(joined.joinFleetId).toBe('other');
    expect(joined.isScanning).toBe(false);
  });
});

describe('expedition strength', () => {
  it('is enough for full finds at a depth', () => {
    const state = withCruisers(rankedCorp('explorer', { explorer: 4 }), 12);
    const fleet = state.systems.fleet.fleets[firstFleet(state)];
    expect(expeditionStrength(state, fleet)).toBeGreaterThan(strengthFor(NULL_DEPTH));
    expect(forecastExpedition(state, fleet, NULL_DEPTH, 0).reaches).toBe(NULL_DEPTH);
    expect(strengthFor(MAX_DEPTH)).toBeGreaterThan(strengthFor(NULL_DEPTH));
  });
});
