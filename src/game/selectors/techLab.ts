import { holds } from '@/game/licences/licences.logic';
import type { Blueprint, GameState } from '@/types/game.types';
import { CONTRACT_PRICE, TECH_ORDER_RECIPES } from '@/game/paths/contracts';
import { rankOpens } from '@/game/paths/ranks';
import { BLUEPRINT_DEFINITIONS, MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';
import { getMaxResearchSlots, jobSeconds, usableCopies } from '@/game/systems/manufacturing/manufacturing.logic';
import { maxCopyRuns, runOutputs } from '@/game/tree/industrialistRules';
import { treeValue } from '@/game/tree/effects';

/** <summary>The research level at which a blueprint opens its Advanced version.</summary> */
export const TECH_RESEARCH_LEVEL = 5;

/** <summary>The next lab step toward filling Advanced orders.</summary> */
export type LabStep =
  | { kind: 'buy-cores'; recipeId: string; datacoreId: string; amount: number }
  | { kind: 'research'; recipeId: string; blueprintId: string; level: number }
  | { kind: 'copy'; recipeId: string; blueprintId: string; runs: number };

/** <summary>The recipe that makes a good, or null when none does.</summary> */
export function recipeFor(good: string | undefined): string | null {
  return Object.entries(MANUFACTURING_RECIPES).find(([, recipe]) => !!good && good in recipe.outputs)?.[0] ?? null;
}

/**
 * <summary>The Advanced recipes orders ask for that are worth building by average prices, the best paid for each hour of factory time first.</summary>
 * <returns>Recipe ids. Empty when no ordered Advanced good pays more than its inputs.</returns>
 */
export function techGoals(state: GameState): string[] {
  const { prices } = state.systems.market;
  const [low, high] = CONTRACT_PRICE.tech;
  const worth = (goods: Record<string, number>) => Object.entries(goods).reduce((sum, [id, amount]) => sum + (prices[id] ?? 0) * amount, 0);
  return TECH_ORDER_RECIPES
    .map(recipeId => {
      const recipe = MANUFACTURING_RECIPES[recipeId];
      return { recipeId, perSecond: (worth(recipe.outputs) * (low + high) / 2 * (1 + treeValue(state, 'techPrice')) + worth(runOutputs(state, recipe)) - worth(recipe.outputs) - worth(recipe.inputs)) / jobSeconds(state, recipeId, 1) };
    })
    .filter(goal => goal.perSecond > 0)
    .sort((a, b) => b.perSecond - a.perSecond)
    .map(goal => goal.recipeId);
}

function original(state: GameState, itemId: string, tier: Blueprint['tier']): Blueprint | undefined {
  return state.systems.manufacturing.blueprints.find(blueprint => blueprint.itemId === itemId && blueprint.tier === tier && blueprint.type === 'original');
}

function sourceOf(techRecipeId: string): string | null {
  return Object.entries(BLUEPRINT_DEFINITIONS).find(([, definition]) => definition.t2RecipeId === techRecipeId)?.[0] ?? null;
}

function stepToward(state: GameState, recipeId: string): LabStep | null {
  if (usableCopies(state, recipeId).length > 0) return null;
  const tech = original(state, recipeId, 2);
  if (tech) return tech.isLocked ? null : { kind: 'copy', recipeId, blueprintId: tech.id, runs: maxCopyRuns(state) };
  const sourceId = sourceOf(recipeId);
  const source = sourceId ? original(state, sourceId, 1) : undefined;
  if (!sourceId || !source || source.isLocked || source.researchLevel >= TECH_RESEARCH_LEVEL) return null;
  const { datacoreId } = BLUEPRINT_DEFINITIONS[sourceId];
  if ((state.resources[datacoreId] ?? 0) < 1) return { kind: 'buy-cores', recipeId, datacoreId, amount: TECH_RESEARCH_LEVEL - source.researchLevel };
  return { kind: 'research', recipeId, blueprintId: source.id, level: source.researchLevel + 1 };
}

/**
 * <summary>What the lab should do next so the corporation can build for Advanced orders: buy research cores, research a blueprint to the level that opens Advanced, then copy the Advanced blueprint whenever no copy is left. The best paid good comes first, and other goods use the lab slots it leaves free.</summary>
 * <returns>The step, or null while bulk orders are not open, there is no Blueprint lab licence, the lab is full, or every good has a copy ready or work under way.</returns>
 */
export function nextLabStep(state: GameState): LabStep | null {
  const { manufacturing, factions } = state.systems;
  if (!rankOpens(state, 'bulk') || !factions.homeStationId || !holds(state, 'blueprint-lab')) return null;
  if (manufacturing.researchJobs.length + manufacturing.copyJobs.length >= getMaxResearchSlots(state)) return null;
  for (const recipeId of techGoals(state)) {
    const step = stepToward(state, recipeId);
    if (step) return step;
  }
  return null;
}

/** <summary>Research cores to keep in stock for the Advanced blueprints still being worked toward, by resource.</summary> */
export function labKeep(state: GameState): Record<string, number> {
  const keep: Record<string, number> = {};
  if (!rankOpens(state, 'bulk')) return keep;
  for (const recipeId of techGoals(state)) {
    const sourceId = sourceOf(recipeId);
    const source = sourceId ? original(state, sourceId, 1) : undefined;
    if (!sourceId || !source || original(state, recipeId, 2)) continue;
    const { datacoreId } = BLUEPRINT_DEFINITIONS[sourceId];
    keep[datacoreId] = (keep[datacoreId] ?? 0) + Math.max(0, TECH_RESEARCH_LEVEL - source.researchLevel - (source.isLocked ? 1 : 0));
  }
  return keep;
}
