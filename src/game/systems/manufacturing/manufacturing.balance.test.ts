import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';

const MIN_MARGIN = 0.03;
const MAX_MARGIN = 0.6;

describe('factory balance', () => {
  const prices = createInitialState().systems.market.prices;
  const priced = Object.values(MANUFACTURING_RECIPES).filter(recipe => {
    const [outputId] = Object.keys(recipe.outputs);
    return (prices[outputId] ?? 0) > 0;
  });

  it.each(priced.map(recipe => [recipe.id, recipe] as const))('%s sells for a little more than its inputs', (_id, recipe) => {
    const cost = Object.entries(recipe.inputs).reduce((sum, [id, amount]) => sum + (prices[id] ?? 0) * amount, 0);
    const value = Object.entries(recipe.outputs).reduce((sum, [id, amount]) => sum + (prices[id] ?? 0) * amount, 0);
    const margin = value / cost - 1;
    expect(margin).toBeGreaterThanOrEqual(MIN_MARGIN);
    expect(margin).toBeLessThanOrEqual(MAX_MARGIN);
  });
});
