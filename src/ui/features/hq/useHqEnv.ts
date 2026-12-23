import { useEffect, useMemo, useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import type { TimeWindow } from '@/game/history/window';
import { HqEnv } from '@/ui/features/hq/model/env';
import { windowOf, type HqRange } from '@/ui/features/hq/model/range';
import type { HqChoices } from '@/ui/features/hq/model/types';
import type { GameState } from '@/types/game.types';

const REFRESH_MS = 2000;

/** <summary>The game as it was at most two seconds ago, so pages full of figures are not worked out again on every tick.</summary> */
function useSettledState(): GameState {
  const [state, setState] = useState(() => useGameStore.getState().state);
  useEffect(() => {
    const timer = window.setInterval(() => setState(useGameStore.getState().state), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, []);
  return state;
}

/** <summary>What HQ pages are drawn from, for the chosen period.</summary> */
export function useHqEnv(range: HqRange, picked: TimeWindow | null, visitFrom: number | null, choices: HqChoices): HqEnv {
  const state = useSettledState();
  return useMemo(() => new HqEnv(state, windowOf(state, range, picked, visitFrom), choices), [choices, picked, range, state, visitFrom]);
}
