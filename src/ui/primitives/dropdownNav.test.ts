import { describe, expect, it } from 'vitest';
import { firstEnabled, groupRuns, lastEnabled, placeMenu, stepEnabled, typeaheadMatch, type NavOption } from '@/ui/primitives/dropdownNav';

const OPTIONS: NavOption[] = [
  { label: 'Price', group: 'Market' },
  { label: 'Stock', group: 'Market', disabled: true },
  { label: 'Supply', group: 'Market' },
  { label: 'Security', group: 'Safety' },
  { label: 'Sentries', group: 'Safety', disabled: true },
];

describe('dropdown navigation', () => {
  it('steps over disabled options and stops at the ends', () => {
    expect(stepEnabled(OPTIONS, 0, 1)).toBe(2);
    expect(stepEnabled(OPTIONS, 2, -1)).toBe(0);
    expect(stepEnabled(OPTIONS, 3, 1)).toBe(3);
    expect(stepEnabled(OPTIONS, 0, -1)).toBe(0);
    expect(stepEnabled(OPTIONS, 0, 6)).toBe(3);
  });

  it('finds the first and last enabled options', () => {
    expect(firstEnabled(OPTIONS)).toBe(0);
    expect(lastEnabled(OPTIONS)).toBe(3);
    expect(firstEnabled([{ label: 'x', disabled: true }])).toBe(-1);
  });

  it('jumps by typed letters, cycling on a repeated letter', () => {
    expect(typeaheadMatch(OPTIONS, 's', 0)).toBe(2);
    expect(typeaheadMatch(OPTIONS, 's', 2)).toBe(3);
    expect(typeaheadMatch(OPTIONS, 's', 3)).toBe(2);
    expect(typeaheadMatch(OPTIONS, 'ss', 2)).toBe(3);
    expect(typeaheadMatch(OPTIONS, 'sec', 0)).toBe(3);
    expect(typeaheadMatch(OPTIONS, 'zz', 0)).toBe(-1);
  });

  it('keeps neighbouring options of a group together', () => {
    expect(groupRuns(OPTIONS)).toEqual([
      { group: 'Market', indexes: [0, 1, 2] },
      { group: 'Safety', indexes: [3, 4] },
    ]);
    expect(groupRuns([{ label: 'a' }, { label: 'b', group: 'G' }]).map(run => run.group)).toEqual([undefined, 'G']);
  });

  it('opens below when there is room and above near the bottom edge', () => {
    const view = { width: 1000, height: 800 };
    const below = placeMenu({ left: 100, top: 100, bottom: 132, width: 200 }, view, 256, 360);
    expect(below.top).toBe(136);
    expect(below.width).toBe(256);
    expect(below.maxHeight).toBe(360);
    const above = placeMenu({ left: 900, top: 700, bottom: 732, width: 200 }, view, 256, 360);
    expect(above.bottom).toBe(104);
    expect(above.left).toBe(1000 - 256 - 8);
  });
});
