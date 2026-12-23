import { describe, expect, it } from 'vitest';
import { compactNumber, compareDelta, formatCompareValue } from '@/ui/primitives/compare';

describe('compare', () => {
  it('shortens numbers', () => {
    expect(compactNumber(950)).toBe('950');
    expect(compactNumber(30_812)).toBe('30.8K');
    expect(compactNumber(-1_250_000)).toBe('−1.25M');
    expect(compactNumber(4.8)).toBe('4.8');
  });

  it('formats values by kind, with a dash for missing ones', () => {
    expect(formatCompareValue('isk-hour', 86_000)).toBe('86.0K/h');
    expect(formatCompareValue('multiplier', 1.78)).toBe('×1.78');
    expect(formatCompareValue('seconds', 54)).toBe('54s');
    expect(formatCompareValue('security', 'lowsec')).toBe('Dim space');
    expect(formatCompareValue('ore-hour', null)).toBe('—');
  });

  it('shows a change between two percentages as a relative change, like every other row', () => {
    expect(compareDelta({ label: 'Time mining', format: 'percent', now: 45, next: 100, better: 'higher' })).toEqual({ text: '▲ +122%', tone: 'good' });
    expect(compareDelta({ label: 'Time mining', format: 'percent', now: 0, next: 100, better: 'higher' })).toEqual({ text: '▲ from 0%', tone: 'good' });
  });

  it('marks a rise as good when higher is better, with the amount and percentage', () => {
    expect(compareDelta({ label: 'Ore/h', format: 'ore-hour', now: 17_300, next: 30_800, better: 'higher' })).toEqual({ text: '▲ +13.5K (+78%)', tone: 'good' });
  });

  it('marks a longer trip as bad and a shorter one as good', () => {
    expect(compareDelta({ label: 'Trip', format: 'seconds', now: 0, next: 108, better: 'lower' })).toEqual({ text: '▼ +1m 48s', tone: 'bad' });
    expect(compareDelta({ label: 'Trip', format: 'seconds', now: 108, next: 54, better: 'lower' })?.tone).toBe('good');
  });

  it('compares security levels by risk', () => {
    expect(compareDelta({ label: 'Security', format: 'security', now: 'highsec', next: 'lowsec', better: 'lower' })).toEqual({ text: '▼ riskier', tone: 'bad' });
    expect(compareDelta({ label: 'Security', format: 'security', now: 'highsec', next: 'highsec', better: 'lower' })).toBeNull();
  });

  it('gives no change for text rows or a missing side', () => {
    expect(compareDelta({ label: 'Doing', format: 'text', now: 'Mining', next: 'Trading', better: null })).toBeNull();
    expect(compareDelta({ label: 'Bounty', format: 'isk', now: null, next: 5000, better: 'higher' })).toBeNull();
  });
});
