import { useEffect, useState } from 'react';
import { estimateSecondsToFull, type HoldSample } from '@/game/selectors/fleetActions';

const WINDOW_MS = 90_000;

const samplesByKey = new Map<string, HoldSample[]>();

function record(key: string, used: number, now: number): HoldSample[] {
  const previous = samplesByKey.get(key) ?? [];
  const last = previous[previous.length - 1];
  const reset = last !== undefined && used < last.used;
  const base = reset ? [] : previous;
  const next = last && !reset && last.used === used ? base : [...base, { at: now, used }];
  const trimmed = next.filter(sample => now - sample.at <= WINDOW_MS);
  const kept = trimmed.length > 0 ? trimmed : [{ at: now, used }];
  samplesByKey.set(key, kept);
  return kept;
}

/**
 * <summary>Seconds until a hold is full, from how fast it filled over the last 90 seconds.</summary>
 * <returns>Seconds left, 0 when full, or null while the hold is not filling or history is too short.</returns>
 * <remarks>History lives for the browser session only and restarts whenever the hold empties.</remarks>
 */
export function useHoldEta(key: string, used: number, capacity: number): number | null {
  const [eta, setEta] = useState<number | null>(() => estimateSecondsToFull(samplesByKey.get(key) ?? [], capacity));
  useEffect(() => {
    setEta(estimateSecondsToFull(record(key, used, Date.now()), capacity));
  }, [key, used, capacity]);
  return eta;
}
