import { describe, expect, it } from 'vitest';
import { CORP_FACT_TEXT, contactText, readingText } from '@/ui/features/corporations/corpText';

describe('corporation readings as text', () => {
  it('rounds a range to two digits and keeps an exact number whole', () => {
    expect(readingText({ low: 62_320_000, high: 95_160_000 })).toBe('62M–95M');
    expect(readingText({ low: 1_034_000, high: 1_662_000 })).toBe('1M–1.7M');
    expect(readingText({ low: 104_200, high: 166_200 })).toBe('100K–170K');
    expect(readingText({ low: 62_320_000, high: 62_320_000 })).toBe('62.32M');
    expect(readingText({ low: 24.2, high: 36.4 }, CORP_FACT_TEXT.reach.format, CORP_FACT_TEXT.reach.unit)).toBe('24–36 LY');
    expect(readingText({ low: 0.065, high: 0.1 }, CORP_FACT_TEXT.nullsec.format)).toBe('6.5%–10.0%');
  });

  it('shows contact to a quarter point', () => {
    expect(contactText(2.26)).toBe('2.25');
    expect(contactText(3)).toBe('3');
  });
});
