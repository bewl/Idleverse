import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { priceVsAverage, rankManufacturingOptions, rankRefiningOptions } from '@/game/selectors/industry';
import { selectMarketListings } from '@/game/selectors/market';
import type { GameState } from '@/types/game.types';

function stateWith(resources: Record<string, number>): GameState {
  const state = structuredClone(createInitialState());
  state.resources = { ...state.resources, ...resources };
  return state;
}

describe('industry rankings', () => {
  it('lists only ores with at least one full batch, sorted by profit per hour', () => {
    const options = rankRefiningOptions(stateWith({ ferrock: 250, corite: 99 }));
    expect(options.map(option => option.oreId)).toEqual(['ferrock']);
    expect(options[0].batches).toBe(2);
    expect(options[0].secondsOfWork).toBe(120);
    const sorted = rankRefiningOptions(stateWith({ ferrock: 1000, corite: 1000, silisite: 1000 }));
    for (let index = 1; index < sorted.length; index += 1) {
      expect(sorted[index - 1].profitPerHour).toBeGreaterThanOrEqual(sorted[index].profitPerHour);
    }
  });

  it('offers a recipe only when its materials are in stock', () => {
    expect(rankManufacturingOptions(stateWith({ ferrite: 0, silite: 0 })).some(option => option.recipeId === 'craft-hull-plate')).toBe(false);
    const option = rankManufacturingOptions(stateWith({ ferrite: 400, silite: 100 })).find(entry => entry.recipeId === 'craft-hull-plate');
    expect(option?.maxRuns).toBe(5);
  });
});

describe('market listings', () => {
  it('reports stock, value and auto-sell settings', () => {
    const state = stateWith({ ferrock: 120 });
    state.systems.market.autoSell = { ferrock: { enabled: true, threshold: 20 } };
    const ferrock = selectMarketListings(state).find(listing => listing.resourceId === 'ferrock');
    expect(ferrock?.stock).toBe(120);
    expect(ferrock?.value).toBe((ferrock?.unitPrice ?? 0) * 120);
    expect(ferrock?.autoSell).toBe(true);
    expect(ferrock?.keep).toBe(20);
  });

  it('compares the local price with the base price', () => {
    const state = stateWith({});
    const vs = priceVsAverage(state, 'ferrock');
    const wholeIskSlack = 1 / state.systems.market.prices['ferrock'];
    expect(vs).toBeGreaterThanOrEqual(-0.4 - wholeIskSlack);
    expect(vs).toBeLessThanOrEqual(0.4);
    expect(priceVsAverage(state, 'not-a-resource')).toBe(0);
  });
});
