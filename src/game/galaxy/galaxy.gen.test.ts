import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { generateGalaxy, generateGalaxyPositions, getSystemById, getSystemByIndex, GALAXY_SYSTEM_COUNT } from '@/game/galaxy/galaxy.gen';
import { DEFAULT_GALAXY_SEED } from '@/stores/initialState';

const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

describe('galaxy generation', () => {
  it('matches the output recorded before caching was added', () => {
    expect(hash(generateGalaxy(DEFAULT_GALAXY_SEED))).toBe('093c584fbd431bd5a79f5605109fc708a9168704678dde2ad898ee0ffd8e958f');
    expect(hash(generateGalaxy(12345))).toBe('e6b875305f97da8724d80ce9d313df570de58a5ebfdb65d3c84ba44250d20944');
    expect(hash(generateGalaxyPositions(12345, GALAXY_SYSTEM_COUNT))).toBe('aaab4442daddb3ca985a0b87e9d4394d716dcf51723b1cd955ee4f2c20521252');
    expect(hash(getSystemById(DEFAULT_GALAXY_SEED, 'sys-37'))).toBe('826797c4abb1815d8218277b7e3bf1547274d2a03531ffd5af5c343ebb24fdb8');
    expect(hash(getSystemById(DEFAULT_GALAXY_SEED, 'home'))).toBe('5f1092b8f7597c30d88859c51fbf1e0b1a77586d0aa530510f1e23836851f275');
  });

  it('returns the cached galaxy on repeat calls', () => {
    expect(generateGalaxy(777)).toBe(generateGalaxy(777));
    expect(getSystemByIndex(777, 12)).toBe(generateGalaxy(777)[12]);
  });

  it('keeps seeds independent after the cache evicts older entries', () => {
    const first = hash(generateGalaxy(1));
    for (let seed = 2; seed < 10; seed += 1) generateGalaxy(seed);
    expect(hash(generateGalaxy(1))).toBe(first);
    expect(hash(generateGalaxy(2))).not.toBe(first);
  });

  it('falls back to a centre system for out-of-range ids', () => {
    const system = getSystemByIndex(DEFAULT_GALAXY_SEED, GALAXY_SYSTEM_COUNT + 5);
    expect(system.x).toBe(0.5);
    expect(system.y).toBe(0.5);
  });
});
