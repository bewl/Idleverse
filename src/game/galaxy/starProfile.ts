import type { StarSystem, StarType } from '@/types/galaxy.types';

/** <summary>How many stars a system's centre holds.</summary> */
export type StarMultiplicity = 'single' | 'binary' | 'trinary';

/** <summary>Chances of a binary and a trinary centre by star class: massive young stars are most often multiple, small red dwarfs least, and black holes almost never.</summary> */
export const STAR_MULTIPLICITY_ODDS: Record<StarType, { binary: number; trinary: number }> = {
  O: { binary: 0.45, trinary: 0.18 },
  B: { binary: 0.42, trinary: 0.14 },
  A: { binary: 0.36, trinary: 0.1 },
  F: { binary: 0.32, trinary: 0.08 },
  G: { binary: 0.28, trinary: 0.06 },
  K: { binary: 0.24, trinary: 0.05 },
  M: { binary: 0.2, trinary: 0.03 },
  'white-dwarf': { binary: 0.3, trinary: 0.04 },
  neutron: { binary: 0.25, trinary: 0.02 },
  'black-hole': { binary: 0.08, trinary: 0 },
};

/** <summary>How much bigger a binary or trinary centre draws than a single star of the same class.</summary> */
export const STAR_MULTIPLICITY_SCALE: Record<StarMultiplicity, number> = { single: 1, binary: 1.12, trinary: 1.22 };

/** <summary>The star size a G-type star has, against which other classes are scaled.</summary> */
export const STAR_REFERENCE_SIZE = 10;

/** <summary>The smallest and largest scale a star class gives its orb.</summary> */
export const STAR_CLASS_SCALE_RANGE: readonly [number, number] = [0.55, 1.45];

const STAR_CLASS_SCALE_POWER = 0.9;

function hashUnit(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** <summary>Whether a system's centre is a single, binary or trinary star, fixed by the system itself.</summary> */
export function starMultiplicity(system: Pick<StarSystem, 'id' | 'x' | 'y' | 'starType'>): StarMultiplicity {
  const odds = STAR_MULTIPLICITY_ODDS[system.starType];
  const roll = hashUnit(`${system.id}|${system.x}|${system.y}|stars`);
  if (roll < odds.trinary) return 'trinary';
  return roll < odds.trinary + odds.binary ? 'binary' : 'single';
}

const orbScaleCache = new WeakMap<object, number>();

/** <summary>How large a system's orb draws on the map against a single G-type star: larger for massive classes and for binary and trinary centres, smaller for dwarfs and stellar remnants.</summary> */
export function starOrbScale(system: Pick<StarSystem, 'id' | 'x' | 'y' | 'starType' | 'starSize'>): number {
  const cached = orbScaleCache.get(system);
  if (cached !== undefined) return cached;
  const [min, max] = STAR_CLASS_SCALE_RANGE;
  const classScale = Math.max(min, Math.min(max, Math.pow(system.starSize / STAR_REFERENCE_SIZE, STAR_CLASS_SCALE_POWER)));
  const scale = classScale * STAR_MULTIPLICITY_SCALE[starMultiplicity(system)];
  orbScaleCache.set(system, scale);
  return scale;
}

const REMNANT_NAME: Partial<Record<StarSystem['starType'], string>> = { 'white-dwarf': 'White dwarf', neutron: 'Neutron star', 'black-hole': 'Black hole' };

/** <summary>What kind of star it is in a few words, such as "G-type star" or "White dwarf".</summary> */
export function starKindLabel(type: StarSystem['starType']): string {
  return REMNANT_NAME[type] ?? `${type}-type star`;
}

/** <summary>A short name for a system's star configuration, such as "B-type binary".</summary> */
export function starConfigurationLabel(system: Pick<StarSystem, 'id' | 'x' | 'y' | 'starType'>): string {
  const type = REMNANT_NAME[system.starType] ?? `${system.starType}-type`;
  const multiplicity = starMultiplicity(system);
  return multiplicity === 'single' ? type : `${type} ${multiplicity}`;
}
