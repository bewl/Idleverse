import type { OperationKind } from '@/game/selectors/operations';

/** <summary>The map colour for each kind of operation, used for the ring around a system and its icons.</summary> */
export const OPERATION_COLOR: Record<OperationKind, string> = {
  hq: '#fde68a',
  production: '#f59e0b',
  mining: '#22d3ee',
  trade: '#34d399',
  goods: '#f0abfc',
  combat: '#fb7185',
  outpost: '#a78bfa',
  fleet: '#94a3b8',
};

/** <summary>The small symbol drawn for each kind of operation when the map is zoomed in.</summary> */
export const OPERATION_GLYPH: Record<OperationKind, string> = {
  hq: '⌂',
  production: '⚙',
  mining: '⛏',
  trade: '⇄',
  goods: '▣',
  combat: '⚔',
  outpost: '⬢',
  fleet: '◆',
};
