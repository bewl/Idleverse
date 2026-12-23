import type { GameState } from '@/types/game.types';
import { FOCUS_IDS, corpFocuses, type FocusId } from '@/game/focus/focus.config';
import { pathsAtRank } from '@/game/paths/ranks';

/** <summary>The rank in a path that opens room for another focus.</summary> */
export const FOCUS_SLOT_RANK = 3;

/** <summary>How many focuses the corporation may follow at once: one, plus one for each path at rank 3.</summary> */
export function focusSlots(state: GameState): number {
  return Math.min(FOCUS_IDS.length, 1 + pathsAtRank(state, FOCUS_SLOT_RANK));
}

/** <summary>How many more fleets each path at rank 3 lets the corporation keep.</summary> */
export const FLEETS_PER_PATH = 2;

/** <summary>How many fleets the corporation may keep: a base number, plus two for each path at rank 3.</summary> */
export function fleetSlots(state: GameState): number {
  return state.systems.fleet.maxFleets + FLEETS_PER_PATH * pathsAtRank(state, FOCUS_SLOT_RANK);
}

/** <summary>True when the corporation follows a focus.</summary> */
export function hasFocus(state: GameState, focus: FocusId): boolean {
  return corpFocuses(state.corp).includes(focus);
}

/**
 * <summary>Turns a focus on or off. With room for one focus, turning another on replaces it.</summary>
 * <returns>The new state, or null when it is the only focus left or there is no room for more.</returns>
 */
export function withFocusToggled(state: GameState, focus: FocusId): GameState | null {
  const now = corpFocuses(state.corp);
  const slots = focusSlots(state);
  let next: FocusId[];
  if (now.includes(focus)) {
    if (now.length === 1) return null;
    next = now.filter(id => id !== focus);
  } else if (slots === 1) {
    next = [focus];
  } else {
    if (now.length >= slots) return null;
    next = [...now, focus];
  }
  return { ...state, corp: { ...state.corp, focus: next[0], moreFocuses: next.slice(1) } };
}
