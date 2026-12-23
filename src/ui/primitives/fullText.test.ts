import { describe, expect, it } from 'vitest';
import { isCutOff, placeFullText } from '@/ui/primitives/fullText';

const viewport = { width: 1000, height: 700 };
const label = { width: 200, height: 30 };

describe('full text label', () => {
  it('is needed only for text that ends in an ellipsis because it does not fit', () => {
    expect(isCutOff('ellipsis', 140, 100)).toBe(true);
    expect(isCutOff('ellipsis', 100, 100)).toBe(false);
    expect(isCutOff('clip', 140, 100)).toBe(false);
  });

  it('counts text squeezed to nothing, but not hidden text with no size at all', () => {
    expect(isCutOff('ellipsis', 140, 0)).toBe(true);
    expect(isCutOff('ellipsis', 0, 0)).toBe(false);
  });

  it('sits above the text, lined up with its start', () => {
    expect(placeFullText({ left: 300, top: 200, bottom: 216 }, label, viewport)).toEqual({ left: 300, top: 164 });
  });

  it('goes below when there is no room above', () => {
    expect(placeFullText({ left: 300, top: 20, bottom: 36 }, label, viewport)).toEqual({ left: 300, top: 42 });
  });

  it('stays inside the window at the edges', () => {
    expect(placeFullText({ left: 950, top: 200, bottom: 216 }, label, viewport).left).toBe(792);
    expect(placeFullText({ left: -40, top: 200, bottom: 216 }, label, viewport).left).toBe(8);
  });
});
