import { useEffect } from 'react';
import { create } from 'zustand';
import { useGameStore } from '@/stores/gameStore';
import { computeNetWorth } from '@/game/selectors/hq';

const SAMPLE_EVERY_MS = 60_000;
const MAX_SAMPLES = 1440;

/** <summary>One net worth reading.</summary> */
export interface NetWorthSample {
  at: number;
  value: number;
}

interface NetWorthHistoryState {
  samples: NetWorthSample[];
  add: (sample: NetWorthSample) => void;
}

/** <summary>Net worth readings taken once a minute while the game is open; kept for this session only.</summary> */
export const useNetWorthHistory = create<NetWorthHistoryState>(set => ({
  samples: [],
  add: sample => set(state => ({ samples: [...state.samples, sample].slice(-MAX_SAMPLES) })),
}));

/** <summary>Takes a net worth reading on the first game tick and then once a minute of game time.</summary> */
export function useNetWorthSampler(): void {
  useEffect(() => {
    const take = () => {
      const { state } = useGameStore.getState();
      const { samples, add } = useNetWorthHistory.getState();
      const last = samples[samples.length - 1];
      if (last && state.lastUpdatedAt - last.at < SAMPLE_EVERY_MS) return;
      add({ at: state.lastUpdatedAt, value: computeNetWorth(state) });
    };
    return useGameStore.subscribe(take);
  }, []);
}

/** <summary>ISK per second and the change over the last hour, from the readings taken so far.</summary> */
export function netWorthTrend(samples: ReadonlyArray<NetWorthSample>, current: number, nowMs: number): { perSecond: number | null; lastHour: number | null } {
  if (samples.length === 0) return { perSecond: null, lastHour: null };
  const recent = samples.find(sample => nowMs - sample.at <= 10 * 60_000) ?? samples[samples.length - 1];
  const seconds = (nowMs - recent.at) / 1000;
  const perSecond = seconds >= 30 ? (current - recent.value) / seconds : null;
  const hourAgo = samples.find(sample => nowMs - sample.at <= 3_600_000);
  const lastHour = hourAgo && nowMs - hourAgo.at >= 5 * 60_000 ? current - hourAgo.value : null;
  return { perSecond, lastHour };
}
