import type { FocusId } from '@/game/focus/focus.config';
import type { GameState } from '@/types/game.types';
import type { TreeBuild } from '@/types/paths.types';
import { treeKeyDef, type TreeEffects, type TreeKey } from '@/game/tree/keys';
import { treeNodes } from '@/game/tree/nodes';

const sums = new WeakMap<readonly number[], TreeEffects>();
const NOTHING: TreeEffects = {};

function addUp(parts: Iterable<TreeEffects | undefined>): TreeEffects {
  const total: TreeEffects = {};
  const prices: TreeEffects = {};
  for (const part of parts) {
    for (const [key, amount] of Object.entries(part ?? {}) as Array<[TreeKey, number]>) {
      const side = amount < 0 ? prices : total;
      side[key] = (side[key] ?? 0) + amount;
    }
  }
  for (const key of new Set([...Object.keys(total), ...Object.keys(prices)]) as Set<TreeKey>) {
    total[key] = Math.round((Math.min(treeKeyDef(key).limit ?? Infinity, total[key] ?? 0) + (prices[key] ?? 0)) * 1e6) / 1e6;
  }
  return total;
}

/** <summary>What a set of nodes adds up to. Gains are held to each effect's limit; prices always count in full.</summary> */
export function sumEffects(focus: FocusId, ids: readonly number[]): TreeEffects {
  const nodes = treeNodes(focus);
  return addUp(ids.map(id => nodes[id]?.effects));
}

/** <summary>What a build does.</summary> */
export function buildEffects(focus: FocusId, build: TreeBuild | undefined): TreeEffects {
  if (!build || build.nodes.length === 0) return NOTHING;
  let total = sums.get(build.nodes);
  if (!total) sums.set(build.nodes, total = sumEffects(focus, build.nodes));
  return total;
}

const wholes = new WeakMap<object, TreeEffects>();

/** <summary>What the builds in all trees do together, with each effect held to its limit.</summary> */
export function allEffects(state: Pick<GameState, 'paths'>): TreeEffects {
  const trees = state.paths?.trees;
  if (!trees) return NOTHING;
  let total = wholes.get(trees);
  if (!total) {
    const parts = (Object.entries(trees) as Array<[FocusId, TreeBuild]>).map(([focus, build]) => buildEffects(focus, build)).filter(part => part !== NOTHING);
    wholes.set(trees, total = parts.length > 1 ? addUp(parts) : parts[0] ?? NOTHING);
  }
  return total;
}

/** <summary>True when the corporation has spent any points on skills.</summary> */
export function hasSkillsTaken(state: Pick<GameState, 'paths'>): boolean {
  return allEffects(state) !== NOTHING;
}

/** <summary>How much of an effect the corporation's skills give; zero without any.</summary> */
export function treeValue(state: Pick<GameState, 'paths'>, key: TreeKey): number {
  return allEffects(state)[key] ?? 0;
}

/** <summary>What skills add to the corporation's shared bonuses, such as warp speed.</summary> */
export function treeModifiers(state: Pick<GameState, 'paths'>): Record<string, number> {
  const total: Record<string, number> = {};
  for (const [key, amount] of Object.entries(allEffects(state)) as Array<[TreeKey, number]>) {
    for (const modifier of treeKeyDef(key).modifiers ?? []) total[modifier] = (total[modifier] ?? 0) + amount;
  }
  return total;
}

/** <summary>Adds what the corporation's skills give to the bonuses every corporation has.</summary> */
export function withTreeModifiers(state: Pick<GameState, 'paths'>, base: Readonly<Record<string, number>>): Record<string, number> {
  const total: Record<string, number> = { ...base };
  for (const [modifier, amount] of Object.entries(treeModifiers(state))) total[modifier] = (total[modifier] ?? 0) + amount;
  return total;
}
