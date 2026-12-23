import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { STAR_CLASS_SCALE_RANGE, STAR_MULTIPLICITY_SCALE, starConfigurationLabel, starMultiplicity, starOrbScale } from '@/game/galaxy/starProfile';
import type { StarSystem } from '@/types/galaxy.types';

const systems = generateGalaxy(createInitialState().galaxy.seed);

function average(list: StarSystem[]): number {
  return list.reduce((sum, system) => sum + starOrbScale(system), 0) / list.length;
}

describe('star profile', () => {
  it('draws massive classes larger than dwarfs and remnants', () => {
    const of = (type: StarSystem['starType']) => systems.filter(system => system.starType === type);
    expect(average(of('O'))).toBeGreaterThan(average(of('G')));
    expect(average(of('G'))).toBeGreaterThan(average(of('M')));
    expect(average(of('M'))).toBeGreaterThan(average(of('white-dwarf')));
  });

  it('keeps every orb within the class range times the largest configuration', () => {
    const [min, max] = STAR_CLASS_SCALE_RANGE;
    for (const system of systems) {
      expect(starOrbScale(system)).toBeGreaterThanOrEqual(min);
      expect(starOrbScale(system)).toBeLessThanOrEqual(max * STAR_MULTIPLICITY_SCALE.trinary + 1e-9);
    }
  });

  it('mixes single, binary and trinary centres and stays fixed per system', () => {
    const counts = { single: 0, binary: 0, trinary: 0 };
    for (const system of systems) counts[starMultiplicity(system)]++;
    expect(counts.single).toBeGreaterThan(counts.binary);
    expect(counts.binary).toBeGreaterThan(counts.trinary);
    expect(counts.trinary).toBeGreaterThan(0);
    const again = generateGalaxy(createInitialState().galaxy.seed);
    expect(again.map(starMultiplicity)).toEqual(systems.map(starMultiplicity));
  });

  it('names the configuration', () => {
    const binary = systems.find(system => system.starType === 'K' && starMultiplicity(system) === 'binary')!;
    expect(starConfigurationLabel(binary)).toBe('K-type binary');
  });
});
