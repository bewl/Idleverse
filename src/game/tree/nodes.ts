import type { FocusId } from '@/game/focus/focus.config';
import type { SkillEntry, TreeContent } from '@/game/tree/content.types';
import { EXPLORER_TREE } from '@/game/tree/explorer';
import { INDUSTRIALIST_TREE } from '@/game/tree/industrialist';
import { MERCENARY_TREE } from '@/game/tree/mercenary';
import { TRADER_TREE } from '@/game/tree/trader';
import { isPrice, treeKeyDef, type TreeEffects, type TreeKey } from '@/game/tree/keys';
import { CLUSTERS_PER_REGION, treeShape, type TreeSpot } from '@/game/tree/shape';

/** <summary>A node with its place and its skill.</summary> */
export interface TreeNode extends TreeSpot {
  name: string;
  effects: TreeEffects;
}

/** <summary>The trees there are, by path.</summary> */
export const TREE_CONTENT: Partial<Record<FocusId, TreeContent>> = { mercenary: MERCENARY_TREE, explorer: EXPLORER_TREE, trader: TRADER_TREE, industrialist: INDUSTRIALIST_TREE };

/** <summary>The paths that have a tree.</summary> */
export const TREE_PATHS = Object.keys(TREE_CONTENT) as FocusId[];

function fill(focus: FocusId, content: TreeContent): TreeNode[] {
  const used = new Map<number, number>();
  return treeShape(focus).spots.map(spot => {
    const region = content.regions[spot.region];
    let entry: SkillEntry = region.travel;
    if (spot.cluster >= 0) {
      const cluster = region.clusters[spot.cluster % CLUSTERS_PER_REGION];
      if (spot.kind === 'notable') {
        const at = used.get(spot.cluster) ?? 0;
        used.set(spot.cluster, at + 1);
        entry = cluster.notables[at];
      } else {
        entry = spot.kind === 'cornerstone' ? cluster.cornerstone! : cluster.steps[spot.variant % cluster.steps.length];
      }
    }
    return { ...spot, name: entry[0], effects: entry[1] };
  });
}

const filled = new Map<FocusId, readonly TreeNode[]>();

/** <summary>Every node of a path's tree, by id; empty for a path without one.</summary> */
export function treeNodes(focus: FocusId): readonly TreeNode[] {
  let nodes = filled.get(focus);
  if (!nodes) {
    const content = TREE_CONTENT[focus];
    filled.set(focus, nodes = content ? fill(focus, content) : []);
  }
  return nodes;
}

/** <summary>One thing a skill or a build does, in words.</summary> */
export interface EffectLine {
  key: TreeKey;
  text: string;
  /** <summary>True when it costs the player something.</summary> */
  price: boolean;
}

/** <summary>What some effects do, line by line, gains first.</summary> */
export function effectLines(effects: TreeEffects): EffectLine[] {
  return (Object.entries(effects) as Array<[TreeKey, number]>)
    .map(([key, amount]) => ({ key, text: treeKeyDef(key).text(amount), price: isPrice(key, amount) }))
    .sort((a, b) => Number(a.price) - Number(b.price));
}

const NUMBERS = /[\d.,]*\d%?/g;

/** <summary>The number in an effect's words that changes with the amount, such as "12%"; null for a plain rule.</summary> */
export function amountText(key: TreeKey, amount: number): string | null {
  const { text } = treeKeyDef(key);
  const now = text(amount).match(NUMBERS) ?? [];
  const other = text(amount + 0.031).match(NUMBERS) ?? [];
  const at = now.findIndex((value, index) => value !== other[index]);
  return at < 0 ? null : now[at];
}
