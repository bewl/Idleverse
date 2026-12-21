import type { GameState } from '@/types/game.types';
import { BATCH_SIZE_BASE, BATCH_TIME_SECONDS, ORE_YIELD_TABLE } from '@/game/systems/reprocessing/reprocessing.config';
import { getReprocessingYield } from '@/game/systems/reprocessing/reprocessing.logic';
import { MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';
import { canAffordRecipe, getManufacturingSpeedMultiplier } from '@/game/systems/manufacturing/manufacturing.logic';
import { getEffectiveSellPrice, getLocalPrice } from '@/game/systems/market/market.logic';

/** <summary>A refining job the player could start now, valued at current sell prices.</summary> */
export interface RefiningOption {
  oreId: string;
  stock: number;
  batches: number;
  secondsOfWork: number;
  yieldPerBatch: Record<string, number>;
  profitPerHour: number;
}

/** <summary>A manufacturing job the player could start now, valued at current sell prices when its output sells.</summary> */
export interface ManufacturingOption {
  recipeId: string;
  name: string;
  category: string;
  maxRuns: number;
  secondsPerRun: number;
  profitPerHour: number | null;
}

function valueOf(state: GameState, goods: Record<string, number>, scale = 1): number {
  return Object.entries(goods).reduce((sum, [resourceId, amount]) => sum + getEffectiveSellPrice(state, resourceId) * amount * scale, 0);
}

/**
 * <summary>Lists ores with at least one batch in stock, best profit per hour first.</summary>
 * <remarks>Profit compares the minerals a batch yields with selling the ore as it is, so a negative value means selling the ore pays more.</remarks>
 */
export function rankRefiningOptions(state: GameState): RefiningOption[] {
  return Object.keys(ORE_YIELD_TABLE)
    .map(oreId => {
      const stock = Math.floor(state.resources[oreId] ?? 0);
      const batches = Math.floor(stock / BATCH_SIZE_BASE);
      const yieldPerBatch = getReprocessingYield(state, oreId, BATCH_SIZE_BASE);
      const gainPerBatch = valueOf(state, yieldPerBatch) - getEffectiveSellPrice(state, oreId) * BATCH_SIZE_BASE;
      return {
        oreId,
        stock,
        batches,
        secondsOfWork: batches * BATCH_TIME_SECONDS,
        yieldPerBatch,
        profitPerHour: Math.round(gainPerBatch * (3600 / BATCH_TIME_SECONDS)),
      };
    })
    .filter(option => option.batches > 0)
    .sort((left, right) => right.profitPerHour - left.profitPerHour);
}

/**
 * <summary>Lists recipes the player can afford at least once, best profit per hour first; recipes whose output has no market price come last with a null profit.</summary>
 * <remarks>Tech II recipes that need a blueprint copy are left out; they are started from the blueprint itself.</remarks>
 */
export function rankManufacturingOptions(state: GameState): ManufacturingOption[] {
  const speed = getManufacturingSpeedMultiplier(state);
  return Object.values(MANUFACTURING_RECIPES)
    .filter(recipe => !recipe.isTech2 && canAffordRecipe(recipe.id, 1, state))
    .map(recipe => {
      const maxRuns = Object.entries(recipe.inputs).reduce(
        (lowest, [resourceId, amount]) => Math.min(lowest, Math.floor((state.resources[resourceId] ?? 0) / amount)),
        Number.POSITIVE_INFINITY,
      );
      const secondsPerRun = recipe.timeCost / speed;
      const outputValue = valueOf(state, recipe.outputs);
      const profitPerHour = outputValue > 0 ? Math.round(((outputValue - valueOf(state, recipe.inputs)) / secondsPerRun) * 3600) : null;
      return { recipeId: recipe.id, name: recipe.name, category: recipe.category, maxRuns: Number.isFinite(maxRuns) ? maxRuns : 0, secondsPerRun, profitPerHour };
    })
    .sort((left, right) => (right.profitPerHour ?? Number.NEGATIVE_INFINITY) - (left.profitPerHour ?? Number.NEGATIVE_INFINITY));
}

/** <summary>How far the local price of a resource sits from its base price, as a fraction (0.14 means 14% above).</summary> */
export function priceVsAverage(state: GameState, resourceId: string): number {
  const base = state.systems.market.prices[resourceId] ?? 0;
  if (base === 0) return 0;
  return getLocalPrice(state, resourceId, state.galaxy.currentSystemId) / base - 1;
}
