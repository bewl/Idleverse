export interface FoldState {
  closed: boolean;
  keepOpen: boolean;
}

/**
 * <summary>Whether a panel shows folded: the player closed it, or space is tight and they have not asked to keep it open.</summary>
 * <param name="tight">Whether the layout wants the panel's space right now.</param>
 */
export function isFolded(state: FoldState, tight: boolean): boolean {
  return state.closed || (tight && !state.keepOpen);
}

/** <summary>The state after the player presses the panel's fold button. Opening it while space is tight keeps it open from then on; folding it while space is tight leaves it open for when there is room again.</summary> */
export function toggleFold(state: FoldState, tight: boolean): FoldState {
  if (isFolded(state, tight)) return { closed: false, keepOpen: tight || state.keepOpen };
  return tight ? { closed: false, keepOpen: false } : { closed: true, keepOpen: false };
}
