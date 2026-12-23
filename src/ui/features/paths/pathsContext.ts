import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { GameState } from '@/types/game.types';
import { useGameStore } from '@/stores/gameStore';
import type { PlaceId } from '@/ui/primitives';

/** <summary>How often the Paths panel works its lists out again, in milliseconds.</summary> */
export const PATHS_REFRESH_MS = 1_000;

/** <summary>What the tabs of the Paths panel share: the game state they show, and a way to run an action and show the result at once.</summary> */
export interface PathsView {
  state: GameState;
  /** <summary>Runs an action, shows its message when it works and a warning when it does not.</summary> */
  run: (action: () => boolean, done: string) => boolean;
}

/** <summary>Shares the panel's view with its tabs.</summary> */
export const PathsContext = createContext<PathsView | null>(null);

/** <summary>The picture cards of the open Paths tab show when they have none of their own.</summary> */
export const PathArtContext = createContext<PlaceId | null>(null);

/** <summary>The view shared by the Paths panel.</summary> */
export function usePaths(): PathsView {
  const view = useContext(PathsContext);
  if (!view) throw new Error('usePaths needs a Paths panel around it');
  return view;
}

/** <summary>A copy of the game state that changes once a second, so lists stay still long enough to read, and the message of the last action.</summary> */
export function usePathsView(): { view: PathsView; note: { text: string; ok: boolean } | null } {
  const [state, setState] = useState(() => useGameStore.getState().state);
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null);
  useEffect(() => {
    const take = () => setState(useGameStore.getState().state);
    const timer = window.setInterval(take, PATHS_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!note) return;
    const timer = window.setTimeout(() => setNote(null), 5_000);
    return () => window.clearTimeout(timer);
  }, [note]);
  const run = useCallback((action: () => boolean, done: string) => {
    const ok = action();
    setNote({ text: ok ? done : 'That did not work. The game has moved on since the list was drawn.', ok });
    setState(useGameStore.getState().state);
    return ok;
  }, []);
  return { view: useMemo(() => ({ state, run }), [state, run]), note };
}
