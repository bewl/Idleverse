import { useMemo } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { selectRunningTimers } from '@/game/selectors/runningTimers';
import { selectAttentionItems, selectFleetStorage } from '@/game/selectors/attention';

export function useActivitySnapshot() {
  const state = useGameStore(s => s.state);
  return useMemo(() => {
    const now = Date.now();
    return {
      now,
      timers: selectRunningTimers(state, now),
      attention: selectAttentionItems(state),
      storage: selectFleetStorage(state),
    };
  }, [state]);
}
