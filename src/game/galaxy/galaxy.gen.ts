/**
 * Procedural galaxy generation.
 *
 * Everything here is computed from a global seed + system index — nothing is stored
 * except the player's visit flags and depletion overrides in GalaxyState.
 *
 * Design notes:
 * - 4,000 systems laid out by galaxyLayout.ts in regions, constellations and corridors
 * - System 0 ("home") is fixed — Firstlamp, Lit space, G-type star, in the core region
 * - Security comes from civilisation's reach in the layout; star types only set looks
 * - Each system has 2–7 celestial bodies; asteroid belts carry ore templates
 * - Belt IDs map to the same belt-template IDs in mining.config so the mining
 *   system can gate them by skill without any changes to that system
 */

import type { StarSystem, CelestialBody, StarType, SystemSecurity, BodyType, GalacticSector } from '@/types/galaxy.types';
import type { FactionId } from '@/types/faction.types';
import {
  mulberry32, childSeed, randInt, randFloat, randPick, randWeighted,
} from '@/game/utils/prng';
import { REGION_NAMES, NULL_REGION_NAME, UNCLAIMED_REGION_NAMES } from '@/game/systems/factions/faction.config';
import { systemById } from '@/game/galaxy/jumpGraph';
import { DEFAULT_GALAXY_LAYOUT, generateGalaxyLayout, type BorderPermeability, type BorderRelation, type GalaxyLayout, type RegionCharacter } from '@/game/galaxy/galaxyLayout';

// ─── Configuration ─────────────────────────────────────────────────────────

export const GALAXY_SYSTEM_COUNT = DEFAULT_GALAXY_LAYOUT.systemCount;

/** Number of sector grid columns/rows (16×16 = 256 sectors). */
export const SECTOR_GRID_SIZE = 16;

/** Galaxy width in light-years (1 galaxy unit = GALAXY_WIDTH_LY). */
export const GALAXY_WIDTH_LY = DEFAULT_GALAXY_LAYOUT.widthLY;

// ─── Star type metadata ────────────────────────────────────────────────────

const STAR_META: Record<StarType, { color: string; size: number; security: Array<{ value: SystemSecurity; weight: number }> }> = {
  'O':          { color: '#a0c4ff', size: 14, security: [{ value: 'nullsec', weight: 5 }, { value: 'lowsec', weight: 3 }, { value: 'highsec', weight: 1 }] },
  'B':          { color: '#c7e1ff', size: 13, security: [{ value: 'nullsec', weight: 3 }, { value: 'lowsec', weight: 4 }, { value: 'highsec', weight: 1 }] },
  'A':          { color: '#ddeeff', size: 12, security: [{ value: 'lowsec', weight: 3 }, { value: 'highsec', weight: 3 }, { value: 'nullsec', weight: 2 }] },
  'F':          { color: '#fffacd', size: 11, security: [{ value: 'highsec', weight: 4 }, { value: 'lowsec', weight: 3 }, { value: 'nullsec', weight: 1 }] },
  'G':          { color: '#ffe47a', size: 10, security: [{ value: 'highsec', weight: 6 }, { value: 'lowsec', weight: 2 }, { value: 'nullsec', weight: 1 }] },
  'K':          { color: '#ffb347', size: 9,  security: [{ value: 'highsec', weight: 5 }, { value: 'lowsec', weight: 3 }, { value: 'nullsec', weight: 1 }] },
  'M':          { color: '#ff6b47', size: 8,  security: [{ value: 'highsec', weight: 3 }, { value: 'lowsec', weight: 4 }, { value: 'nullsec', weight: 2 }] },
  'neutron':    { color: '#c0eeff', size: 6,  security: [{ value: 'nullsec', weight: 9 }, { value: 'lowsec', weight: 1 }, { value: 'highsec', weight: 0 }] },
  'white-dwarf':{ color: '#e8f0ff', size: 5,  security: [{ value: 'nullsec', weight: 5 }, { value: 'lowsec', weight: 3 }, { value: 'highsec', weight: 1 }] },
  'black-hole': { color: '#6030a0', size: 18, security: [{ value: 'nullsec', weight: 10 }, { value: 'lowsec', weight: 0 }, { value: 'highsec', weight: 0 }] },
};

// Weighted pool for random star type rolling (skew toward common M/K/G)
const STAR_TYPE_POOL: Array<{ value: StarType; weight: number }> = [
  { value: 'M',          weight: 22 },
  { value: 'K',          weight: 18 },
  { value: 'G',          weight: 14 },
  { value: 'F',          weight: 10 },
  { value: 'A',          weight: 8  },
  { value: 'B',          weight: 5  },
  { value: 'O',          weight: 3  },
  { value: 'white-dwarf',weight: 4  },
  { value: 'neutron',    weight: 3  },
  { value: 'black-hole', weight: 2  },
];

// ─── Ore belts by security tier ───────────────────────────────────────────

const HIGHSEC_BELTS  = ['belt-ferrock', 'belt-corite', 'belt-silisite', 'belt-platonite'];
const LOWSEC_BELTS   = ['belt-darkstone', 'belt-hematite', 'belt-voidite', 'belt-ionite'];
const NULLSEC_BELTS  = ['belt-arkonite', 'belt-crokitite'];

/** Returns which ore belt IDs are available in a system of a given security tier. */
export function getBeltsForSecurity(security: SystemSecurity): string[] {
  switch (security) {
    case 'highsec': return HIGHSEC_BELTS;
    case 'lowsec':  return [...HIGHSEC_BELTS, ...LOWSEC_BELTS];
    case 'nullsec': return [...HIGHSEC_BELTS, ...LOWSEC_BELTS, ...NULLSEC_BELTS];
  }
}

// ─── Body colours ─────────────────────────────────────────────────────────

const ROCKY_COLOURS  = ['#a89070', '#8c7a6b', '#b09a80', '#9c8878', '#7a6a58'];
const GAS_COLOURS    = ['#e8c878', '#d4a860', '#f0d890', '#c8a050', '#e0b870'];
const ICE_COLOURS    = ['#a8d8f0', '#b8e8ff', '#90c8e8', '#c0ddf0', '#a0ccee'];
const LAVA_COLOURS   = ['#e8521c', '#c04010', '#e86030', '#f07040', '#d04820'];
const WATER_COLOURS  = ['#4090d8', '#3878c8', '#50a0e8', '#2868b8', '#4888d0'];
const BARREN_COLOURS = ['#888890', '#787888', '#a0a0b0', '#909098', '#70707a'];
const BELT_COLOURS   = ['#a08868', '#b09878', '#907858', '#887050', '#c0a880'];
const MOON_COLOURS   = ['#b0b0c0', '#a8a8b8', '#c0c0d0', '#909098', '#a0a0b0'];

function bodyColor(rng: () => number, type: BodyType): string {
  switch (type) {
    case 'rocky':         return randPick(rng, ROCKY_COLOURS);
    case 'barren':        return randPick(rng, BARREN_COLOURS);
    case 'gas-giant':     return randPick(rng, GAS_COLOURS);
    case 'ice-giant':     return randPick(rng, ICE_COLOURS);
    case 'lava-world':    return randPick(rng, LAVA_COLOURS);
    case 'water-world':   return randPick(rng, WATER_COLOURS);
    case 'asteroid-belt': return randPick(rng, BELT_COLOURS);
    case 'moon':          return randPick(rng, MOON_COLOURS);
  }
}

// ─── Name generation ──────────────────────────────────────────────────────

const NAME_PREFIXES = [
  'Aether', 'Vela', 'Pyrax', 'Nova', 'Zeta', 'Keth', 'Sol', 'Eris',
  'Nyx', 'Orrin', 'Cygni', 'Lyra', 'Drakon', 'Velar', 'Omex', 'Tharsis',
  'Korvan', 'Iridus', 'Xanthis', 'Pell', 'Rixa', 'Turax', 'Brennis',
  'Myron', 'Vorena', 'Helion', 'Sindra', 'Kalar', 'Zondra', 'Arix',
  'Helix', 'Cetus', 'Ulrix', 'Pharon', 'Vanos', 'Kyris', 'Delphi',
  'Ixara', 'Thorun', 'Pyroth', 'Velkan', 'Noval', 'Soran', 'Aquila',
  'Cephis', 'Mundra', 'Raxton', 'Thyris', 'Ostara', 'Luxar',
  'Meridian', 'Arctis', 'Corvus', 'Fenrix', 'Garant', 'Helkon',
  'Ikarix', 'Joral', 'Kroval', 'Lygos', 'Marix', 'Nexara',
];

const NAME_SUFFIXES = [
  'Prime', 'Minor', 'Alpha', 'Beta', 'Gamma', 'Delta',
  'Major', 'Ultima', 'Proxima', 'Secundus', 'Tertius',
  'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII',
  'A', 'B', 'C', 'Core', 'Reach', 'Deep', 'Void',
  'Expanse', 'Landing', 'Shoal', 'Passage', 'Junction',
  'Point', 'Ford', 'Bastion', 'Drift', 'Frontier',
  'Haven', 'Nexus', 'Hold', 'Verge', 'Crossing',
];

function generateSystemName(rng: () => number, index: number): string {
  if (index === 0) return 'Firstlamp';
  const prefix = randPick(rng, NAME_PREFIXES);
  const suffix = randPick(rng, NAME_SUFFIXES);
  return `${prefix} ${suffix}`;
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

// ─── Position generation ──────────────────────────────────────────────────

const GALAXY_CACHE = new Map<number, StarSystem[]>();
const LAYOUT_CACHE = new Map<number, GalaxyLayout>();
const REGION_CACHE = new Map<number, GalaxyRegion[]>();
const GALAXY_CACHE_LIMIT = 4;

function remember<T>(cache: Map<number, T>, seed: number, value: T): T {
  if (cache.size >= GALAXY_CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(seed, value);
  return value;
}

function rememberGalaxy(seed: number, systems: StarSystem[]): StarSystem[] {
  return remember(GALAXY_CACHE, seed, systems);
}

/**
 * <summary>The generated shape of a seed's galaxy: regions, constellations, corridors and each system's place and security. Cached per seed.</summary>
 * <param name="seed">The galaxy seed.</param>
 * <returns>The layout, with home first.</returns>
 */
export function galaxyLayout(seed: number): GalaxyLayout {
  return LAYOUT_CACHE.get(seed) ?? remember(LAYOUT_CACHE, seed, generateGalaxyLayout(seed));
}

/**
 * <summary>Every system's position, in index order, with the home system first. Height above the galactic plane is in z.</summary>
 * <param name="seed">The galaxy seed.</param>
 * <returns>Normalised positions.</returns>
 */
export function generateGalaxyPositions(seed: number): Array<{ x: number; y: number; z: number }> {
  return galaxyLayout(seed).systems.map(({ x, y, z }) => ({ x, y, z }));
}


/** <summary>The name of the core region, where the home system sits.</summary> */
export const HOME_REGION_NAME = REGION_NAMES.concordat[0];

/** <summary>One named region of the galaxy, with the faction that holds it and where its systems gather on the map.</summary> */
export interface GalaxyRegion {
  index: number;
  name: string;
  /** <summary>The faction that holds the region, or null for unclaimed territory.</summary> */
  factionId: FactionId | null;
  character: RegionCharacter;
  /** <summary>The average position of the region's systems, in normalised galaxy units.</summary> */
  x: number;
  y: number;
  z: number;
  systemCount: number;
  /** <summary>The regions whose border with this one can be crossed somewhere.</summary> */
  neighbours: number[];
  /** <summary>Every region this one borders, how the holders regard each other, and how freely ships may cross.</summary> */
  borders: Array<{ region: number; permeability: BorderPermeability; relation: BorderRelation; hazard: boolean; crossings: number }>;
}


/**
 * <summary>The galaxy's named regions, in layout order with the core first. Each region has a different name and is held by one faction or none.</summary>
 * <param name="seed">The galaxy seed.</param>
 * <returns>The regions.</returns>
 */
export function galaxyRegions(seed: number): GalaxyRegion[] {
  const cached = REGION_CACHE.get(seed);
  if (cached) return cached;
  const layout = galaxyLayout(seed);
  const rng = mulberry32(childSeed(seed, 0x2e610a));
  const used = new Set<string>([HOME_REGION_NAME]);
  const sums = layout.regions.map(() => ({ x: 0, y: 0, z: 0, count: 0 }));
  for (const system of layout.systems) {
    const sum = sums[system.region];
    sum.x += system.x; sum.y += system.y; sum.z += system.z; sum.count++;
  }
  const regions = layout.regions.map((region): GalaxyRegion => {
    const factionId = region.owner as FactionId | null;
    let name = HOME_REGION_NAME;
    if (region.index !== 0) {
      const names = factionId ? REGION_NAMES[factionId] : UNCLAIMED_REGION_NAMES;
      const free = names.filter(candidate => !used.has(candidate));
      name = free.length ? randPick(rng, free) : `${randPick(rng, names)} ${ROMAN[region.index % ROMAN.length]}`;
      used.add(name);
    }
    const sum = sums[region.index];
    const count = Math.max(1, sum.count);
    return {
      index: region.index,
      name,
      factionId,
      character: region.character,
      x: sum.x / count,
      y: sum.y / count,
      z: sum.z / count,
      systemCount: sum.count,
      neighbours: layout.regionLinks.filter(link => link.includes(region.index)).map(([a, b]) => (a === region.index ? b : a)),
      borders: layout.borders.filter(border => border.regions.includes(region.index)).map(border => ({
        region: border.regions[0] === region.index ? border.regions[1] : border.regions[0],
        permeability: border.permeability,
        relation: border.relation,
        hazard: border.hazard,
        crossings: border.crossings.length,
      })),
    };
  });
  return remember(REGION_CACHE, seed, regions);
}

const UNCLAIMED_NULL_SHARE: Record<RegionCharacter, number> = { core: 0, heartland: 0, frontier: 0.5, remote: 0.6 };

function systemFaction(globalSeed: number, region: GalaxyRegion, security: SystemSecurity, constellation: number): FactionId | null {
  if (!region.factionId) return null;
  if (security !== 'nullsec') return region.factionId;
  const roll = mulberry32(childSeed(globalSeed, 0x51a7 + constellation * 7919))();
  return roll < UNCLAIMED_NULL_SHARE[region.character] ? null : region.factionId;
}

// ─── Station probability per faction ──────────────────────────────────────
const STATION_PROBABILITY: Record<FactionId, number> = {
  concordat: 0.72,
  veldris:   0.60,
  syndicate: 0.50,
  covenant:  0.45,
};

/** <summary>Where a system sits in the galaxy layout and what the layout decided about it.</summary> */
export interface SystemPlacement {
  x: number;
  y: number;
  z: number;
  security: SystemSecurity;
  region: GalaxyRegion;
  constellation: number;
  /** <summary>Neighbouring regions this system's region does not share an open border with.</summary> */
  restrictedBorders: readonly number[];
  /** <summary>Systems across a restricted border that this system may still jump to.</summary> */
  crossings: readonly string[];
}

/**
 * <summary>Generates one star system from the global seed, its index and its place in the galaxy layout.</summary>
 * <param name="globalSeed">The galaxy seed.</param>
 * <param name="index">The system's index; 0 is always the home system.</param>
 * <param name="placement">Where the system sits, its security, and its region and constellation.</param>
 * <returns>The system.</returns>
 */
export function generateSystem(globalSeed: number, index: number, placement: SystemPlacement): StarSystem {
  const rng = mulberry32(childSeed(globalSeed, index * 31337 + 17));
  const { x, y, z, security, region, constellation, restrictedBorders, crossings } = placement;

  if (index === 0) {
    return buildHomeSystem(x, y, z, region, constellation, restrictedBorders, crossings);
  }

  const starType: StarType = randWeighted(rng, STAR_TYPE_POOL);
  const meta = STAR_META[starType];
  const factionId = systemFaction(globalSeed, region, security, constellation);
  const regionName = region.name;

  // Station: only faction-claimed systems can have a station
  const hasStation = factionId !== null && rng() < STATION_PROBABILITY[factionId];
  const stationId = hasStation ? `station-sys-${index}` : null;

  const name = generateSystemName(rng, index);
  const bodies = generateBodies(rng, security, name);

  return {
    id: `sys-${index}`,
    name,
    x, y, z,
    starType,
    security,
    starColor: meta.color,
    starSize:  meta.size,
    bodies,
    visited: false,
    fullyScanned: false,
    factionId,
    stationId,
    regionName,
    regionIndex: region.index,
    constellationIndex: constellation,
    restrictedBorders,
    crossings,
  };
}

/** The home system is always the same — Firstlamp, Lit space, G-type, in the core region. */
function buildHomeSystem(x: number, y: number, z: number, region: GalaxyRegion, constellation: number, restrictedBorders: readonly number[], crossings: readonly string[]): StarSystem {
  return {
    id: 'home',
    name: 'Firstlamp',
    x, y, z,
    starType: 'G',
    security: 'highsec',
    starColor: STAR_META.G.color,
    starSize: STAR_META.G.size,
    factionId: 'concordat',
    stationId: 'station-home',
    regionName: region.name,
    regionIndex: region.index,
    constellationIndex: constellation,
    restrictedBorders,
    crossings,
    bodies: [
      {
        id: 'home-planet-1',
        name: 'Firstlamp I',
        type: 'rocky',
        size: 14,
        color: '#c8a878',
        orbitRadius: 110,
        orbitPeriod: 58,
        beltIds: [],
        richness: {},
      },
      {
        id: 'home-belt-1',
        name: 'Firstlamp Belt Alpha',
        type: 'asteroid-belt',
        size: 6,
        color: '#a08858',
        orbitRadius: 165,
        orbitPeriod: 0,
        beltIds: ['belt-ferrock', 'belt-corite'],
        richness: { 'belt-ferrock': 1.0, 'belt-corite': 0.9 },
      },
      {
        id: 'home-planet-2',
        name: 'Firstlamp II',
        type: 'gas-giant',
        size: 22,
        color: '#e8c060',
        orbitRadius: 230,
        orbitPeriod: 140,
        beltIds: [],
        richness: {},
      },
      {
        id: 'home-belt-2',
        name: 'Firstlamp Belt Beta',
        type: 'asteroid-belt',
        size: 5,
        color: '#907858',
        orbitRadius: 300,
        orbitPeriod: 0,
        beltIds: ['belt-silisite', 'belt-platonite'],
        richness: { 'belt-silisite': 1.1, 'belt-platonite': 0.8 },
      },
      {
        id: 'home-planet-3',
        name: 'Firstlamp III',
        type: 'water-world',
        size: 13,
        color: '#4090d8',
        orbitRadius: 380,
        orbitPeriod: 220,
        beltIds: [],
        richness: {},
      },
    ],
    visited: true,
    fullyScanned: true,
  };
}

/** Generate 2–7 celestial bodies for a system. */
function generateBodies(
  rng: () => number,
  security: SystemSecurity,
  systemName: string,
): CelestialBody[] {
  const available = getBeltsForSecurity(security);
  const bodyCount = randInt(rng, 2, 7);
  const bodies: CelestialBody[] = [];

  // Determine how many asteroid belts to include (1–3)
  const beltCount = randInt(rng, 1, Math.min(3, available.length));

  // Choose which ore belts appear in this system
  const systemBeltIds = shuffled(rng, available).slice(0, randInt(rng, beltCount, Math.min(available.length, beltCount + 2)));

  let orbitRadius = randFloat(rng, 90, 130);
  let beltIndex = 0;

  const planetTypes: BodyType[] = ['rocky', 'barren', 'gas-giant', 'ice-giant', 'lava-world', 'water-world'];

  for (let i = 0; i < bodyCount; i++) {
    orbitRadius += randFloat(rng, 60, 120);
    const period = Math.floor(orbitRadius * 0.7 + randFloat(rng, 0, 40));

    // Decide if this slot is an asteroid belt
    const isAsteroidBelt = beltIndex < systemBeltIds.length && (
      rng() < (beltIndex === 0 ? 0.55 : 0.35) || i === bodyCount - 1 - (systemBeltIds.length - 1 - beltIndex)
    );

    if (isAsteroidBelt) {
      // Pack up to 2 belt templates into this body
      const beltsHere: string[] = [];
      while (beltIndex < systemBeltIds.length && beltsHere.length < 2) {
        beltsHere.push(systemBeltIds[beltIndex++]);
      }
      const richness: Record<string, number> = {};
      for (const bid of beltsHere) {
        richness[bid] = randFloat(rng, 0.6, 1.8);
      }
      bodies.push({
        id: `body-belt-${i}`,
        name: `${systemName} Belt ${ROMAN[i] ?? i + 1}`,
        type: 'asteroid-belt',
        size: randInt(rng, 4, 7),
        color: bodyColor(rng, 'asteroid-belt'),
        orbitRadius,
        orbitPeriod: 0,
        beltIds: beltsHere,
        richness,
      });
    } else {
      const type = randPick(rng, planetTypes);
      const hasMoon = rng() < 0.35 && bodies.length < bodyCount - 1;
      bodies.push({
        id: `body-${i}`,
        name: `${systemName} ${ROMAN[i] ?? i + 1}`,
        type,
        size: type === 'gas-giant' || type === 'ice-giant' ? randInt(rng, 18, 28) : randInt(rng, 8, 16),
        color: bodyColor(rng, type),
        orbitRadius,
        orbitPeriod: period,
        beltIds: [],
        richness: {},
      });
      if (hasMoon) {
        orbitRadius += 20;
        bodies.push({
          id: `body-${i}-moon`,
          name: `${systemName} ${ROMAN[i] ?? i + 1}a`,
          type: 'moon',
          size: randInt(rng, 4, 8),
          color: bodyColor(rng, 'moon'),
          orbitRadius: orbitRadius - 15,
          orbitPeriod: Math.floor(period * 0.22),
          beltIds: [],
          richness: {},
        });
      }
    }
  }

  // Flush remaining belt slots if any
  while (beltIndex < systemBeltIds.length) {
    orbitRadius += randFloat(rng, 60, 100);
    const beltsHere: string[] = [systemBeltIds[beltIndex++]];
    const richness: Record<string, number> = {};
    richness[beltsHere[0]] = randFloat(rng, 0.5, 1.6);
    bodies.push({
      id: `body-belt-extra-${beltIndex}`,
      name: `${systemName} Outer Belt`,
      type: 'asteroid-belt',
      size: 5,
      color: bodyColor(rng, 'asteroid-belt'),
      orbitRadius,
      orbitPeriod: 0,
      beltIds: beltsHere,
      richness,
    });
  }

  return bodies;
}

function shuffled<T>(rng: () => number, arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ─── Galaxy-level helpers ──────────────────────────────────────────────────

const NO_CROSSINGS: readonly string[] = [];
const NO_BORDERS: readonly number[] = [];

/**
 * <summary>The id of the system at an index: 'home' for the first, 'sys-N' for the rest.</summary>
 * <param name="index">The system's index.</param>
 * <returns>The system id.</returns>
 */
export function systemIdAt(index: number): string {
  return index === 0 ? 'home' : `sys-${index}`;
}

/** Full generated galaxy (all systems), cached per seed. Callers must treat the returned array and systems as read-only. */
export function generateGalaxy(seed: number): StarSystem[] {
  const cached = GALAXY_CACHE.get(seed);
  if (cached) return cached;
  const layout = galaxyLayout(seed);
  const regions = galaxyRegions(seed);
  const restricted = regions.map(region => region.borders.filter(border => border.permeability !== 'open').map(border => border.region));
  const crossings = layout.systems.map((): string[] => []);
  for (const border of layout.borders) {
    for (const [i, j] of border.crossings) {
      crossings[i].push(systemIdAt(j));
      crossings[j].push(systemIdAt(i));
    }
  }
  return rememberGalaxy(seed, withUniqueNames(layout.systems.map((placed, i) => generateSystem(seed, i, {
    x: placed.x, y: placed.y, z: placed.z, security: placed.security, region: regions[placed.region], constellation: placed.constellation,
    restrictedBorders: restricted[placed.region],
    crossings: crossings[i].length ? crossings[i] : NO_CROSSINGS,
  }))));
}

/**
 * <summary>Gives every system a different name. A repeated name gets a catalogue number, such as "Xanthis Gamma-2", and its planets and belts are renamed to match.</summary>
 * <param name="systems">The generated systems, in index order.</param>
 * <returns>The same systems, with repeats renamed.</returns>
 */
function withUniqueNames(systems: StarSystem[]): StarSystem[] {
  const seen = new Map<string, number>();
  return systems.map(system => {
    const count = (seen.get(system.name) ?? 0) + 1;
    seen.set(system.name, count);
    if (count === 1) return system;
    let name = `${system.name}-${count}`;
    while (seen.has(name)) name = `${name}b`;
    seen.set(name, 1);
    const oldName = system.name;
    return {
      ...system,
      name,
      bodies: system.bodies.map(body => (body.name.startsWith(oldName) ? { ...body, name: name + body.name.slice(oldName.length) } : body)),
    };
  });
}

/** Get a single system by numeric index from the cached galaxy. Out-of-range indexes fall back to an unclaimed Dark system at the centre of the map. */
export function getSystemByIndex(seed: number, index: number): StarSystem {
  const system = generateGalaxy(seed)[index];
  if (system) return system;
  return generateSystem(seed, index, { x: 0.5, y: 0.5, z: 0.5, security: 'nullsec', region: galaxyRegions(seed)[0], constellation: -1, restrictedBorders: NO_BORDERS, crossings: NO_CROSSINGS });
}

/** Get a system by ID ('home' returns index 0, 'sys-N' returns index N). */
export function getSystemById(seed: number, id: string): StarSystem {
  const known = systemById(generateGalaxy(seed), id);
  if (known) return known;
  const index = id === 'home' ? 0 : parseInt(id.replace('sys-', ''), 10);
  return getSystemByIndex(seed, isNaN(index) ? 0 : index);
}

/** All belt IDs present in a system. */
export function getSystemBeltIds(system: StarSystem): string[] {
  return system.bodies.flatMap(b => b.beltIds);
}

/** Distance in normalised units between two systems (2D navplane, not including Z elevation). */
export function systemDistance(a: StarSystem, b: StarSystem): number {
  const dx = a.x - b.x, dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

// ─── Sector helpers ─────────────────────────────────────────────────────────────────────

/** Stable sector ID from grid column/row. */
export function sectorId(gx: number, gy: number): string {
  return `sec-${gx}-${gy}`;
}

/** Return which sector cell a system belongs to. */
export function systemSector(sys: StarSystem): { gx: number; gy: number } {
  const gx = Math.min(SECTOR_GRID_SIZE - 1, Math.floor(sys.x * SECTOR_GRID_SIZE));
  const gy = Math.min(SECTOR_GRID_SIZE - 1, Math.floor(sys.y * SECTOR_GRID_SIZE));
  return { gx, gy };
}

/** NULL_SEC ore belt IDs for determining sector richness. */
const NULL_ORE_IDS = new Set(['belt-arkonite', 'belt-crokitite']);

/**
 * Build the full sector grid from a generated galaxy.
 * Returns all populated sectors (no empty sector objects are emitted).
 */
export function buildSectors(systems: StarSystem[]): GalacticSector[] {
  const map = new Map<string, GalacticSector>();

  // First pass: accumulate counts and faction tallies
  const factionCounts = new Map<string, Map<FactionId, number>>();
  const regionCounts = new Map<string, Map<string, number>>();

  for (const sys of systems) {
    const { gx, gy } = systemSector(sys);
    const id = sectorId(gx, gy);
    if (!map.has(id)) {
      map.set(id, {
        id, gridX: gx, gridY: gy,
        systemIds: [], systemCount: 0,
        nullSecCount: 0, lowSecCount: 0,
        beltCount: 0, hasNullOres: false,
        regionName: NULL_REGION_NAME,
        dominantFactionId: null,
      });
      factionCounts.set(id, new Map());
      regionCounts.set(id, new Map());
    }
    const regions = regionCounts.get(id)!;
    regions.set(sys.regionName, (regions.get(sys.regionName) ?? 0) + 1);
    const sector = map.get(id)!;
    sector.systemIds.push(sys.id);
    sector.systemCount++;
    if (sys.security === 'nullsec') sector.nullSecCount++;
    if (sys.security === 'lowsec')  sector.lowSecCount++;
    const beltBodies = sys.bodies.filter(b => b.type === 'asteroid-belt');
    sector.beltCount += beltBodies.length;
    if (beltBodies.some(b => b.beltIds.some(bid => NULL_ORE_IDS.has(bid)))) {
      sector.hasNullOres = true;
    }
    // Tally faction presence
    if (sys.factionId) {
      const counts = factionCounts.get(id)!;
      counts.set(sys.factionId, (counts.get(sys.factionId) ?? 0) + 1);
    }
  }

  // Second pass: compute dominantFactionId and regionName from tallies
  for (const [id, sector] of map.entries()) {
    const counts = factionCounts.get(id)!;
    let best: FactionId | null = null;
    let bestCount = 0;
    for (const [fid, cnt] of counts.entries()) {
      if (cnt > bestCount) { bestCount = cnt; best = fid; }
    }
    sector.dominantFactionId = best;
    let bestRegion = 0;
    for (const [name, cnt] of regionCounts.get(id)!.entries()) {
      if (cnt > bestRegion) { bestRegion = cnt; sector.regionName = name; }
    }
  }

  return Array.from(map.values());
}
