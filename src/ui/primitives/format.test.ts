import { describe, expect, it } from 'vitest';
import { clamp01, formatCountdown, formatPercent, formatRate, timerProgress } from '@/ui/primitives/format';

describe('formatCountdown', () => {
  it('reports done for zero, negative, and non-finite input', () => {
    expect(formatCountdown(0)).toBe('done');
    expect(formatCountdown(-5)).toBe('done');
    expect(formatCountdown(Number.NaN)).toBe('done');
  });

  it('rounds partial seconds up', () => {
    expect(formatCountdown(0.2)).toBe('1s');
    expect(formatCountdown(59.4)).toBe('1m 00s');
  });

  it('never prints sixty seconds or sixty minutes', () => {
    expect(formatCountdown(119.5)).toBe('2m 00s');
    expect(formatCountdown(3599.2)).toBe('1h 00m');
  });

  it('uses two units with zero padding', () => {
    expect(formatCountdown(100)).toBe('1m 40s');
    expect(formatCountdown(7500)).toBe('2h 05m');
    expect(formatCountdown(90000)).toBe('1d 01h');
  });
});

describe('formatRate', () => {
  it('signs and scales precision by magnitude', () => {
    expect(formatRate(12.44, 'ISK')).toBe('+12.4 ISK/s');
    expect(formatRate(-0.5)).toBe('−0.50/s');
    expect(formatRate(1234.5, 'ore')).toBe('+1,235 ore/s');
    expect(formatRate(0, 'ore')).toBe('0 ore/s');
  });
});

describe('clamp01 and formatPercent', () => {
  it('clamps out-of-range and non-finite values', () => {
    expect(clamp01(1.4)).toBe(1);
    expect(clamp01(-1)).toBe(0);
    expect(clamp01(Number.POSITIVE_INFINITY)).toBe(0);
    expect(formatPercent(0.684)).toBe('68%');
  });
});

describe('timerProgress', () => {
  it('derives remaining seconds and completed fraction from the end time', () => {
    expect(timerProgress(10_000, 20, 0)).toEqual({ remaining: 10, fraction: 0.5 });
    expect(timerProgress(10_000, 20, 15_000)).toEqual({ remaining: 0, fraction: 1 });
    expect(timerProgress(10_000, 0, 0)).toEqual({ remaining: 10, fraction: 0 });
  });
});
