import { describe, expect, it } from 'vitest';
import { RESOURCE_REGISTRY } from '@/game/resources/resourceRegistry';
import { goodPicture } from '@/ui/primitives/goodPictures';

const WITHOUT_PICTURE = new Set(['credits']);

describe('goodPicture', () => {
  it('has a picture for every good in the game', () => {
    const missing = Object.keys(RESOURCE_REGISTRY).filter(id => !WITHOUT_PICTURE.has(id) && !goodPicture(id));
    expect(missing).toEqual([]);
  });

  it('returns null for an unknown good', () => {
    expect(goodPicture('nothing')).toBeNull();
  });
});
