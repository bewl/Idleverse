import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { buildHqCards, buildReturnPlan, computeNetWorth, netWorthPerSecond } from '@/game/selectors/hq';
import { selectMarketListings } from '@/game/selectors/market';
import type { GameState } from '@/types/game.types';

function fresh(): GameState {
  return structuredClone(createInitialState());
}

describe('net worth', () => {
  it('adds the sale value of stock to the ISK held', () => {
    const state = fresh();
    state.resources.ferrock = 500;
    const stock = selectMarketListings(state).reduce((sum, listing) => sum + listing.value, 0);
    expect(computeNetWorth(state)).toBeCloseTo((state.resources.credits ?? 0) + stock);
    expect(stock).toBeGreaterThan(0);
  });
});

describe('net worth rate', () => {
  it('counts ISK earned plus the sale value of goods produced', () => {
    const state = fresh();
    const listing = selectMarketListings(state)[0];
    const rate = netWorthPerSecond(state, { credits: 2, [listing.resourceId]: 3 });
    expect(rate).toBeCloseTo(2 + 3 * listing.unitPrice);
  });
});

describe('HQ cards', () => {
  it('always returns the four areas in order and flags an empty skill queue', () => {
    const state = fresh();
    state.systems.skills.activeSkillId = null;
    state.systems.skills.queue = [];
    const cards = buildHqCards(state);
    expect(cards.map(card => card.id)).toEqual(['command', 'produce', 'earn', 'grow']);
    expect(cards[3].needsYou).toBe(true);
  });
});

describe('return plan', () => {
  it('suggests a skill when nothing is training and offers selling ore unticked', () => {
    const state = fresh();
    state.systems.skills.activeSkillId = null;
    state.systems.skills.queue = [];
    state.unlocks['system-market'] = true;
    state.resources.ferrock = 1000;
    const plan = buildReturnPlan(state);
    expect(plan.some(item => item.id === 'skill')).toBe(true);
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
