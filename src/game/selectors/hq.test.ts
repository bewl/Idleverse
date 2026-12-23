import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { buildHqCards, buildReturnPlan, computeNetWorth, fleetNetWorth, workInProgressNetWorth } from '@/game/selectors/hq';
import { deployShip } from '@/game/systems/fleet/fleet.logic';
import { HULL_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { selectMarketListings } from '@/game/selectors/market';
import type { GameState } from '@/types/game.types';
import { calculateSellValue, newCorpBrokerFee } from '@/game/systems/market/market.logic';
import { NEW_CORP_BROKER_FEE } from '@/game/balance/constants';

function fresh(): GameState {
  return structuredClone(createInitialState());
}

describe('net worth', () => {
  it('adds the sale value of stock to the marks held', () => {
    const state = fresh();
    state.resources.ferrock = 500;
    const stock = selectMarketListings(state).reduce((sum, listing) => sum + listing.value, 0);
    expect(computeNetWorth(state)).toBeCloseTo((state.resources.credits ?? 0) + stock + fleetNetWorth(state));
    expect(stock).toBeGreaterThan(0);
  });

  it('counts the starting ships', () => {
    const state = fresh();
    expect(Object.keys(state.systems.fleet.ships).length).toBeGreaterThan(0);
    expect(fleetNetWorth(state)).toBeGreaterThan(0);
  });

  it('does not drop when a hull in stock is deployed', () => {
    const state = fresh();
    state.licences = { haulers: 1 };
    state.resources[HULL_DEFINITIONS.hauler.resourceId] = 1;
    const before = computeNetWorth(state);
    const deployed = deployShip(state, 'hauler');
    expect(deployed).not.toBeNull();
    expect(computeNetWorth(deployed as GameState)).toBeCloseTo(before);
    expect(fleetNetWorth(deployed as GameState)).toBeGreaterThan(fleetNetWorth(state));
  });

  it('does not drop when ore goes into the refinery', () => {
    const state = fresh();
    state.resources.ferrock = 500;
    const before = computeNetWorth(state);
    const queued = structuredClone(state);
    queued.resources.ferrock = 400;
    queued.systems.reprocessing.queue = [{ oreId: 'ferrock', amount: 100, progress: 0, isAuto: false }];
    expect(workInProgressNetWorth(queued)).toBeGreaterThan(0);
    expect(computeNetWorth(queued)).toBeCloseTo(before);
  });
});

describe('starting market', () => {
  it('is open from the start and takes a broker fee until it holds a Broker seat', () => {
    const state = fresh();
    expect(state.unlocks['system-market']).toBe(true);
    expect(newCorpBrokerFee(state)).toBe(NEW_CORP_BROKER_FEE);
    const withFee = calculateSellValue(state, 'ferrock', 100);
    const seated = structuredClone(state);
    seated.licences = { 'broker-seat': 1 };
    expect(newCorpBrokerFee(seated)).toBe(0);
    expect(withFee).toBeGreaterThan(0);
    expect(withFee / calculateSellValue(seated, 'ferrock', 100)).toBeCloseTo(1 - NEW_CORP_BROKER_FEE, 2);
  });
});

describe('HQ cards', () => {
  it('always returns the four areas in order and flags a licence it can pay for', () => {
    const state = fresh();
    state.resources.credits = 0;
    expect(buildHqCards(state)[3].needsYou).toBe(false);
    state.resources.credits = 50_000;
    const cards = buildHqCards(state);
    expect(cards.map(card => card.id)).toEqual(['command', 'produce', 'earn', 'grow']);
    expect(cards[3].needsYou).toBe(true);
  });
});

describe('return plan', () => {
  it('offers selling ore unticked', () => {
    const state = fresh();
    state.unlocks['system-market'] = true;
    state.resources.ferrock = 1000;
    const plan = buildReturnPlan(state);
    const sell = plan.find(item => item.id === 'sell');
    expect(sell?.defaultOn).toBe(false);
  });

  it('leaves the refinery out when it still has work', () => {
    const state = fresh();
    state.unlocks['system-reprocessing'] = true;
    state.resources.ferrock = 1000;
    state.systems.reprocessing.queue = [{ oreId: 'ferrock', amount: 100, progress: 0 } as never];
    expect(buildReturnPlan(state).some(item => item.id === 'refine')).toBe(false);
  });
});
