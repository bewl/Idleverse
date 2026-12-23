import { describe, expect, it } from 'vitest';
import { isFolded, toggleFold } from '@/ui/primitives/autoFold';

const fresh = { closed: false, keepOpen: false };

describe('auto fold', () => {
  it('folds only while space is tight, and opens again by itself', () => {
    expect(isFolded(fresh, false)).toBe(false);
    expect(isFolded(fresh, true)).toBe(true);
  });

  it('stays open once the player opens it while space is tight', () => {
    const opened = toggleFold(fresh, true);
    expect(isFolded(opened, true)).toBe(false);
    expect(isFolded(opened, false)).toBe(false);
  });

  it('opens with one press after the player closed it earlier', () => {
    const closed = toggleFold(fresh, false);
    expect(isFolded(closed, false)).toBe(true);
    expect(isFolded(toggleFold(closed, true), true)).toBe(false);
  });

  it('comes back when there is room after being folded while space was tight', () => {
    const refolded = toggleFold(toggleFold(fresh, true), true);
    expect(isFolded(refolded, true)).toBe(true);
    expect(isFolded(refolded, false)).toBe(false);
  });
});
