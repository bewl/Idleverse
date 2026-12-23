import { licenceStep, meets } from '@/game/licences/licences.logic';
import type { GameState, ManufacturingJob, Blueprint, ResearchJob, CopyJob } from '@/types/game.types';
import { LAW_STEP, regionHasStep } from '@/game/paths/charter.rules';
import { MANUFACTURING_RECIPES, BLUEPRINT_DEFINITIONS, BASE_RESEARCH_TIME, BASE_COPY_TIME_MULTIPLIER, DEFAULT_RESEARCH_SLOTS } from './manufacturing.config';
import { getCorpHqBonusFromState } from '@/game/systems/factions/faction.logic';
import { postManufacturingBonus } from '@/game/systems/factions/posts';
import { treeValue } from '@/game/tree/effects';
import { buildsTech, hqLines, jobSpeed } from '@/game/tree/industrialistRules';

export function getManufacturingSpeedMultiplier(state: GameState): number {
  const hqBonus = getCorpHqBonusFromState(state)?.manufacturingSpeedBonus ?? 0;
  return Math.max(0.2, 1 + (state.modifiers['manufacturing-speed'] ?? 0) + hqBonus + postManufacturingBonus(state));
}

export function getResearchSpeedMultiplier(state: GameState): number {
  return 1 + (state.modifiers['blueprint-research-speed'] ?? 0);
}

export function getMaxResearchSlots(state: GameState): number {
  return DEFAULT_RESEARCH_SLOTS + Math.max(0, licenceStep(state, 'blueprint-lab') - 1) + treeValue(state, 'labSlots');
}

/** Compute total time in seconds to research from currentLevel → currentLevel+1. */
export function getResearchTimeForLevel(currentLevel: number): number {
  return Math.round(BASE_RESEARCH_TIME * Math.pow(1.5, currentLevel));
}

/** Compute total copy time in seconds (same formula, 0.5× rate). */
export function getCopyTime(runs: number): number {
  return Math.round(BASE_RESEARCH_TIME * BASE_COPY_TIME_MULTIPLIER * runs);
}

/** <summary>Seconds of lab work to copy a blueprint, before the lab's speed, with skills for copying counted.</summary> */
export function copyWork(state: GameState, runs: number): number {
  return getCopyTime(runs) / Math.max(0.2, 1 + treeValue(state, 'copySpeed'));
}

export function canAffordRecipe(recipeId: string, qty: number, state: GameState, blueprintId?: string): boolean {
  const recipe = MANUFACTURING_RECIPES[recipeId];
  if (!recipe) return false;
  if (!meets(state, recipe.requiredLicence)) return false;
  if (recipe.isTech2) {
    // Require a valid T2 BPC
    if (!blueprintId) return false;
    const bpc = state.systems.manufacturing.blueprints.find(b => b.id === blueprintId);
    if (!bpc || !buildsTech(state, bpc, recipeId)) return false;
    if (bpc.copiesRemaining !== null && bpc.copiesRemaining < 1) return false;
  }
  for (const [resourceId, amount] of Object.entries(recipe.inputs)) {
    if ((state.resources[resourceId] ?? 0) < amount * qty) return false;
  }
  return true;
}

/** <summary>How many units a number of runs of a recipe makes. Advanced parts come ten to a run; everything else comes one at a time.</summary> */
export function unitsMade(recipeId: string, runs: number): number {
  const [perRun = 1] = Object.values(MANUFACTURING_RECIPES[recipeId]?.outputs ?? {});
  return runs * perRun;
}

/** <summary>Runs a blueprint copy still has for new jobs, less those queued jobs will use. One run makes one batch of the recipe. Infinite for a blueprint without a limit.</summary> */
export function copyRunsLeft(state: GameState, blueprint: Blueprint): number {
  if (blueprint.copiesRemaining === null) return Infinity;
  const promised = state.systems.manufacturing.queue.filter(job => job.blueprintId === blueprint.id).reduce((sum, job) => sum + job.quantity, 0);
  return Math.max(0, blueprint.copiesRemaining - promised);
}

/** <summary>The Advanced blueprint copies of a recipe that still have runs for new jobs and are not in the lab; the original too when skills let it build.</summary> */
export function usableCopies(state: GameState, recipeId: string): Blueprint[] {
  return state.systems.manufacturing.blueprints.filter(blueprint => buildsTech(state, blueprint, recipeId) && copyRunsLeft(state, blueprint) > 0);
}

/** <summary>One factory line: where it stands and how fast it works, HQ's first.</summary> */
export interface FactoryLine {
  systemId: string | null;
  speed: number;
}

/** <summary>The corporation's factory lines: those at HQ, one unless skills add more, and one at the Outpost of each region whose charter has the second Great Foundry step. Each works on one job of the queue at a time.</summary> */
export function factoryLines(state: GameState): FactoryLine[] {
  const speed = getManufacturingSpeedMultiplier(state);
  const lines: FactoryLine[] = Array.from({ length: hqLines(state) }, () => ({ systemId: state.systems.factions?.homeStationSystemId ?? null, speed }));
  for (const charter of state.paths?.charters ?? []) {
    if (regionHasStep(state, charter.regionIndex, 'forge', 2)) lines.push({ systemId: charter.systemId, speed: speed * (regionHasStep(state, charter.regionIndex, 'forge', LAW_STEP) ? 2 : 1) });
  }
  return lines;
}

/** <summary>Seconds a line takes for some runs of a recipe, with skills for that kind of job counted.</summary>
 * <param name="speed">The line's speed; the first HQ line's when left out.</param>
 */
export function jobSeconds(state: GameState, recipeId: string, runs: number, speed = getManufacturingSpeedMultiplier(state)): number {
  const recipe = MANUFACTURING_RECIPES[recipeId];
  return recipe ? recipe.timeCost * runs / (speed * jobSpeed(state, recipe, runs)) : 0;
}

/** <summary>Seconds each run takes in a job of about some length at HQ, since skills can make the size of a job matter.</summary>
 * <param name="possible">The most runs there can be.</param>
 */
export function runSecondsIn(state: GameState, recipeId: string, seconds: number, possible = Infinity): number {
  const runs = Math.max(1, Math.min(possible, Math.floor(seconds / jobSeconds(state, recipeId, 1))));
  return jobSeconds(state, recipeId, runs) / runs;
}

/** <summary>Seconds a job in the queue still takes on a line.</summary> */
export function jobSecondsLeft(state: GameState, job: ManufacturingJob, speed: number): number {
  const work = (MANUFACTURING_RECIPES[job.recipeId]?.timeCost ?? 0) * job.quantity;
  return work > 0 ? jobSeconds(state, job.recipeId, job.quantity, speed) * Math.max(0, 1 - job.progress / work) : 0;
}

export interface ManufacturingTickResult {
  completedJobs: Array<{ recipeId: string; qty: number; blueprintId?: string }>;
  resourceProduced: Record<string, number>;
  /** <summary>The queue after the tick: finished jobs gone, and the ones being worked on moved forward.</summary> */
  queue: ManufacturingJob[];
}

export function tickManufacturing(
  state: GameState,
  deltaSeconds: number,
): ManufacturingTickResult {
  const result: ManufacturingTickResult = {
    completedJobs: [],
    resourceProduced: {},
    queue: state.systems.manufacturing.queue,
  };

  if (state.systems.manufacturing.queue.length === 0) return result;

  const lines = factoryLines(state);
  result.queue = state.systems.manufacturing.queue.flatMap((job, index) => {
    const recipe = MANUFACTURING_RECIPES[job.recipeId];
    if (index >= lines.length || !recipe) return [job];
    const progress = job.progress + deltaSeconds * lines[index].speed * jobSpeed(state, recipe, job.quantity);
    if (progress < recipe.timeCost * job.quantity) return [{ ...job, progress }];
    result.completedJobs.push({ recipeId: job.recipeId, qty: job.quantity, blueprintId: job.blueprintId });
    for (const [resourceId, amount] of Object.entries(recipe.outputs)) {
      result.resourceProduced[resourceId] = (result.resourceProduced[resourceId] ?? 0) + amount * job.quantity;
    }
    return [];
  });

  return result;
}

// ─── Research / Copy tick ──────────────────────────────────────────────────

export interface ResearchTickResult {
  completedResearch: ResearchJob[];
  completedCopies: CopyJob[];
  /** New/updated blueprints to merge into state (T2 BPOs unlocked, level-ups). */
  blueprintUpdates: Blueprint[];
  /** IDs of blueprints to add (freshly created T2 BPOs or BPCs). */
  newBlueprints: Blueprint[];
  /** IDs of blueprints to unlock (isLocked → false). */
  unlockBlueprintIds: string[];
}

export function tickResearch(
  state: GameState,
  deltaSeconds: number,
): ResearchTickResult {
  const result: ResearchTickResult = {
    completedResearch: [],
    completedCopies: [],
    blueprintUpdates: [],
    newBlueprints: [],
    unlockBlueprintIds: [],
  };

  if (
    (state.systems.manufacturing.researchJobs?.length ?? 0) === 0 &&
    (state.systems.manufacturing.copyJobs?.length ?? 0) === 0
  ) return result;

  const speedMultiplier = getResearchSpeedMultiplier(state);
  const effectiveDelta  = deltaSeconds * speedMultiplier;

  // Advance research jobs
  for (const job of state.systems.manufacturing.researchJobs) {
    const newProgress = job.progress + effectiveDelta;
    if (newProgress >= job.totalTime) {
      result.completedResearch.push(job);
      // Level up the blueprint
      const bp = state.systems.manufacturing.blueprints.find(b => b.id === job.blueprintId);
      if (bp) {
        const newLevel = job.targetLevel;
        const updated: Blueprint = { ...bp, researchLevel: newLevel, isLocked: false };
        result.blueprintUpdates.push(updated);
        // At level 5: unlock T2 BPO if one doesn't already exist
        if (newLevel >= 5) {
          const def = BLUEPRINT_DEFINITIONS[bp.itemId];
          if (def?.t2RecipeId) {
            const alreadyHasT2 = state.systems.manufacturing.blueprints.some(
              b => b.itemId === def.t2RecipeId && b.tier === 2 && b.type === 'original',
            );
            if (!alreadyHasT2) {
              result.newBlueprints.push({
                id: `bpo-t2-${def.t2RecipeId}`,
                itemId: def.t2RecipeId,
                tier: 2,
                type: 'original',
                researchLevel: 0,
                copiesRemaining: null,
                isLocked: false,
              });
            }
          }
        }
      }
    }
  }

  // Advance copy jobs
  for (const job of state.systems.manufacturing.copyJobs) {
    const newProgress = job.progress + effectiveDelta;
    if (newProgress >= job.totalTime) {
      result.completedCopies.push(job);
      // Find source BPO and unlock it
      const bp = state.systems.manufacturing.blueprints.find(b => b.id === job.blueprintId);
      if (bp) {
        result.unlockBlueprintIds.push(bp.id);
        // Create the BPC
        result.newBlueprints.push({
          id: `bpc-${bp.itemId}-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
          itemId: bp.itemId,
          tier: bp.tier,
          type: 'copy',
          researchLevel: 0,
          copiesRemaining: job.runs,
          isLocked: false,
        });
      }
    }
  }

  return result;
}

