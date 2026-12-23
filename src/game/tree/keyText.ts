import type { PathUnlock } from '@/game/paths/ranks';
import type { PairId } from '@/game/paths/pairs';

/** <summary>What has to be open before an effect does anything: something a path rank opens, or a pair of paths.</summary> */
export type TreeNeed = { unlock: PathUnlock } | { pair: PairId };

/** <summary>The headings effects are listed under in a build's totals, in order.</summary> */
export const TREE_TOPICS = ['Scanning', 'Sites', 'Fights', 'Patrols and leaders', 'Protection and strongholds', 'Chains and charts', 'Expeditions', 'Trade routes', 'Markets', 'Loans, supply and partners', 'Factories', 'Orders', 'Research and designs', 'Travel and repair', 'Ore and cargo'] as const;

/** <summary>The heading an effect is listed under in a build's totals.</summary> */
export type TreeTopic = typeof TREE_TOPICS[number];

/** <summary>The rules of one effect and the words for it.</summary> */
export interface KeyDef {
  topic: TreeTopic;
  /** <summary>What an amount does, in words.</summary> */
  text: (amount: number) => string;
  /** <summary>The corporation bonuses it adds to, for effects shared with skills.</summary> */
  modifiers?: readonly string[];
  /** <summary>The most a build can have of it.</summary> */
  limit?: number;
  needs?: TreeNeed;
  /** <summary>A rule that goes with it, told once under a list of effects.</summary> */
  note?: string;
  /** <summary>True for a rule that only costs.</summary> */
  price?: boolean;
}

/** <summary>A number with two decimals at most.</summary> */
export function trim(value: number): string {
  return `${Math.round(value * 100) / 100}`;
}

/** <summary>A share as a percentage, without its sign.</summary> */
export function pct(share: number): string {
  return `${trim(Math.abs(share) * 100)}%`;
}

/** <summary>Words such as "Ore pockets hold 10% more", with another ending for a negative amount.</summary> */
export function either(before: string, up: string, down: string): (amount: number) => string {
  return amount => `${before} ${pct(amount)} ${amount >= 0 ? up : down}`;
}

/** <summary>Words such as "+10% scan strength".</summary> */
export function signed(after: string): (amount: number) => string {
  return amount => `${amount >= 0 ? '+' : '−'}${pct(amount)} ${after}`;
}

/** <summary>Words for a rule that has no amount.</summary> */
export function always(text: string): () => string {
  return () => text;
}

/** <summary>An amount of marks in words.</summary> */
export function isk(value: number): string {
  return `${Math.round(value).toLocaleString('en-US')} mk`;
}

/** <summary>Checks a list of effects and keeps the names of its keys.</summary> */
export function define<K extends string>(defs: Record<K, KeyDef>): Record<K, KeyDef> {
  return defs;
}
