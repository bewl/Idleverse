import { EXPLORER_KEYS } from '@/game/tree/explorer.keys';
import { INDUSTRIALIST_KEYS } from '@/game/tree/industrialist.keys';
import type { KeyDef } from '@/game/tree/keyText';
import { MERCENARY_KEYS } from '@/game/tree/mercenary.keys';
import { TRADER_KEYS } from '@/game/tree/trader.keys';

/** <summary>Everything a skill can change, with the words that say exactly what an amount of it does.</summary> */
export const TREE_KEYS = { ...EXPLORER_KEYS, ...MERCENARY_KEYS, ...TRADER_KEYS, ...INDUSTRIALIST_KEYS };

/** <summary>Something a skill can change.</summary> */
export type TreeKey = keyof typeof TREE_KEYS;

/** <summary>What a skill changes, and by how much.</summary> */
export type TreeEffects = Partial<Record<TreeKey, number>>;

/** <summary>The rules of one effect.</summary> */
export function treeKeyDef(key: TreeKey): KeyDef {
  return TREE_KEYS[key];
}

/** <summary>True when an amount of an effect costs the player something.</summary> */
export function isPrice(key: TreeKey, amount: number): boolean {
  return !!treeKeyDef(key).price || amount < 0;
}
