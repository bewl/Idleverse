import { useEffect } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { warmNpcTrade } from '@/game/systems/market/npcTrade';

const START_AFTER_MS = 3000;
const SLICE_MS = 6;
const REST_MS = 30;

/** <summary>Works out the galaxy's NPC trade routes in short slices once the game has loaded, so the first hourly tick does not stall the map.</summary> */
export function useNpcTradeWarmup(): void {
  useEffect(() => {
    let timer = 0;
    const run = (skip: number) => {
      const done = warmNpcTrade(useGameStore.getState().state, skip, SLICE_MS);
      if (done !== null) timer = window.setTimeout(() => run(done), REST_MS);
    };
    timer = window.setTimeout(() => run(0), START_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, []);
}
