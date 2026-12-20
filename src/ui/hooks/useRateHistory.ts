import { useEffect, useState } from 'react';

const SAMPLE_INTERVAL_MS = 15_000;
const MAX_SAMPLES = 40;

interface Series {
  values: number[];
  lastSampleAt: number;
}

const seriesByKey = new Map<string, Series>();

function record(key: string, value: number, now: number): number[] {
  const series = seriesByKey.get(key) ?? { values: [], lastSampleAt: 0 };
  if (series.values.length === 0 || now - series.lastSampleAt >= SAMPLE_INTERVAL_MS) {
    series.values = [...series.values, value].slice(-MAX_SAMPLES);
    series.lastSampleAt = now;
    seriesByKey.set(key, series);
  }
  return series.values;
}

/**
 * <summary>Keeps a rolling in-memory history of a rate, sampled every 15 seconds for the last 10 minutes.</summary>
 * <remarks>History lives for the browser session only and is never saved.</remarks>
 */
export function useRateHistory(key: string, value: number): number[] {
  const [values, setValues] = useState<number[]>(() => seriesByKey.get(key)?.values ?? []);
  useEffect(() => {
    const next = record(key, value, Date.now());
    setValues(previous => (previous === next ? previous : next));
  }, [key, value]);
  return values;
}
