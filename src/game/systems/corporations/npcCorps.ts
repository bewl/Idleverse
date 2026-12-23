import type { GameState } from '@/types/game.types';
import type { FactionId } from '@/types/faction.types';
import type { StarSystem } from '@/types/galaxy.types';
import { GALAXY_WIDTH_LY, generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { COMPONENT_RESOURCE_IDS, MINERAL_IDS, MODULE_RESOURCE_IDS, ORE_IDS } from '@/game/resources/resourceRegistry';
import { FACTION_DEFINITIONS, FACTION_RELATIONS } from '@/game/systems/factions/faction.config';
import { marketSize, marketTier } from '@/game/systems/market/marketStock';
import { mulberry32 } from '@/game/utils/prng';

/** <summary>The kind of goods an NPC corporation mostly trades.</summary> */
export type NpcSpeciality = 'ores' | 'minerals' | 'parts' | 'modules';

/** <summary>An NPC corporation: who it is and the traits the galaxy seed rolled for it. Traits never change; its size does.</summary> */
export interface NpcCorp {
  id: string;
  name: string;
  /** <summary>The faction it belongs to, or null for independents.</summary> */
  factionId: FactionId | null;
  homeId: string;
  /** <summary>How far from home it mostly works, in light-years.</summary> */
  homeRangeLy: number;
  speciality: NpcSpeciality;
  /** <summary>How far apart the ends of its routes may be, in light-years.</summary> */
  reachLy: number;
  /** <summary>The smallest price gap it opens a route for.</summary> */
  minGap: number;
  /** <summary>The price gap at which it gives a route up.</summary> */
  exitGap: number;
  /** <summary>Hours it holds on, from full size to nothing, once a route stops paying.</summary> */
  leaveHours: number;
  /** <summary>Hours it stays away after the player stops trading on a route, with no post in the way.</summary> */
  returnHours: number;
  /** <summary>The share of a price gap its routes close at full size.</summary> */
  gapTaken: number;
  /** <summary>How long its trips take next to an average convoy: below 1 is faster.</summary> */
  tripTime: number;
  /** <summary>How much risk weighs on it: 1 is average, lower goes into Dark space more readily.</summary> */
  caution: number;
  /** <summary>How hard its size reacts to good and bad business.</summary> */
  ambition: number;
  /** <summary>The share of its possible routes it runs when the game begins and in ordinary times.</summary> */
  startLevel: number;
}

/** <summary>The goods behind each speciality.</summary> */
export const NPC_SPECIALITY_GOODS: Record<NpcSpeciality, readonly string[]> = {
  ores: ORE_IDS,
  minerals: MINERAL_IDS,
  parts: COMPONENT_RESOURCE_IDS,
  modules: MODULE_RESOURCE_IDS,
};

/** <summary>How each speciality is written for the player.</summary> */
export const NPC_SPECIALITY_LABEL: Record<NpcSpeciality, string> = { ores: 'Ores', minerals: 'Minerals', parts: 'Parts', modules: 'Modules' };

/** <summary>The longest reach a corporation can have, in light-years.</summary> */
export const NPC_CORP_MAX_REACH_LY = 50;

/** <summary>The smallest price gap any corporation flies for.</summary> */
export const NPC_CORP_MIN_GAP = 0.03;

/** <summary>The smallest share of its possible routes a corporation keeps, however badly it does.</summary> */
export const NPC_CORP_CORE_LEVEL = 0.3;

/** <summary>The share of its possible routes a corporation can run at most.</summary> */
export const NPC_CORP_TOP_LEVEL = 1;

/** <summary>Contact needed before a corporation is identified.</summary> */
export const NPC_CONTACT_NEEDED = 5;

type Range = readonly [number, number];

interface CorpMould {
  names: readonly string[];
  specialities: readonly NpcSpeciality[];
  reach: Range;
  gap: Range;
  caution: Range;
  hold: Range;
}

const INDEPENDENT = 'independent';
const FACTION_ORDER: ReadonlyArray<FactionId | typeof INDEPENDENT> = ['concordat', 'concordat', 'concordat', 'concordat', 'concordat', 'covenant', 'covenant', 'covenant', 'covenant', 'syndicate', 'syndicate', 'syndicate', 'veldris', 'veldris', INDEPENDENT, INDEPENDENT];

const MOULDS: Record<FactionId | typeof INDEPENDENT, CorpMould> = {
  concordat: { names: ['Lumen', 'Halcyon', 'Auric', 'Caelum', 'Solace', 'Verity', 'Argent', 'Primrose'], specialities: ['parts', 'modules', 'minerals', 'ores', 'parts'], reach: [22, 40], gap: [0.03, 0.08], caution: [1.2, 2.2], hold: [0.3, 1] },
  covenant: { names: ['Far Lantern', 'Farstead', 'Starwake', 'Driftwell', 'Wayspan', 'Open Hand', 'Palefire'], specialities: ['ores', 'minerals', 'parts', 'modules'], reach: [32, 50], gap: [0.04, 0.1], caution: [0.6, 1.4], hold: [0, 0.6] },
  syndicate: { names: ['Smokeglass', 'Bent Crown', 'Ashfall', 'Nightjar', 'Sable Knot', 'Grey Tithe'], specialities: ['modules', 'parts', 'ores'], reach: [25, 48], gap: [0.06, 0.12], caution: [0.1, 0.6], hold: [0.4, 1] },
  veldris: { names: ['Ironvein', 'Brasshand', 'Cinderlock', 'Deepseam', 'Hammerfall'], specialities: ['ores', 'minerals'], reach: [20, 35], gap: [0.03, 0.06], caution: [0.7, 1.4], hold: [0.5, 1] },
  independent: { names: ['Tallow & Finch', 'Quillon', 'Loose Thread', 'Ninth Berth', 'Oddwater'], specialities: ['minerals', 'modules', 'ores', 'parts'], reach: [20, 50], gap: [0.03, 0.12], caution: [0.3, 1.8], hold: [0, 1] },
};

const SUFFIXES: Record<NpcSpeciality, readonly string[]> = {
  ores: ['Haulage', 'Bulk Lines', 'Ore Transit'],
  minerals: ['Metals', 'Refined Goods', 'Smelters'],
  parts: ['Components', 'Supply', 'Fabrication'],
  modules: ['Outfitters', 'Armature', 'Shipfitting'],
};

const AFFINITY = { friendly: 0.35, neutral: 0.15, rival: 0.05 } as const;
const INDEPENDENT_AFFINITY = 0.45;
const UNCLAIMED_AFFINITY = 0.5;
const INDEPENDENT_UNCLAIMED_AFFINITY = 1.6;
const HOME_CANDIDATES = 40;
const HOME_AREA_LY = 60;
const HOME_AREA_MARKETS = 60;

const casts = new Map<number, { list: readonly NpcCorp[]; byId: ReadonlyMap<string, NpcCorp>; homes: ReadonlyMap<string, StarSystem> }>();

function lyBetween(a: StarSystem, b: StarSystem): number {
  return Math.hypot(a.x - b.x, a.y - b.y) * GALAXY_WIDTH_LY;
}

function shuffled<T>(items: readonly T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function castOf(seed: number) {
  const cached = casts.get(seed);
  if (cached) return cached;
  const rng = mulberry32((seed ^ 0x51ab7e3d) >>> 0);
  const between = ([low, high]: Range, at = rng()) => low + (high - low) * at;
  const markets = generateGalaxy(seed).filter(system => marketTier(marketSize(seed, system.id)) !== 'outpost');
  const names = new Map(Object.entries(MOULDS).map(([key, mould]) => [key, shuffled(mould.names, rng)]));
  const goods = new Map(Object.entries(MOULDS).map(([key, mould]) => [key, shuffled(mould.specialities, rng)]));
  const homes = new Map<string, StarSystem>();
  const list = FACTION_ORDER.map((key, index): NpcCorp => {
    const mould = MOULDS[key];
    const factionId = key === INDEPENDENT ? null : key;
    const pool = markets.filter(system => system.factionId === factionId);
    const from = pool.length > 0 ? pool : markets;
    let home = from[0];
    let widest = -1;
    for (let i = 0; i < HOME_CANDIDATES; i++) {
      const candidate = from[Math.floor(rng() * from.length)];
      const around = from.reduce((count, other) => count + (lyBetween(candidate, other) <= HOME_AREA_LY ? 1 : 0), 0);
      const nearest = Math.min(300, ...[...homes.values()].map(other => lyBetween(candidate, other))) * Math.min(1, around / HOME_AREA_MARKETS);
      if (nearest > widest) { widest = nearest; home = candidate; }
    }
    const speciality = goods.get(key)!.shift() ?? mould.specialities[0];
    const hold = between(mould.hold);
    const heft = rng();
    const minGap = Math.max(NPC_CORP_MIN_GAP, between(mould.gap));
    const id = `corp-${index + 1}`;
    homes.set(id, home);
    return {
      id,
      name: `${names.get(key)!.shift()} ${SUFFIXES[speciality][Math.floor(rng() * SUFFIXES[speciality].length)]}`,
      factionId,
      homeId: home.id,
      homeRangeLy: between([70, 140]),
      speciality,
      reachLy: between(mould.reach),
      minGap,
      exitGap: minGap * between([0.05, 0.25], clampUnit(1 - hold + (rng() - 0.5) * 0.3)),
      leaveHours: between([3, 12], hold),
      returnHours: between([2, 36], clampUnit(hold + (rng() - 0.5) * 0.4)),
      gapTaken: between([0.3, 0.5], heft),
      tripTime: between([0.7, 1.35], clampUnit(heft + (rng() - 0.5) * 0.3)),
      caution: between(mould.caution),
      ambition: between([1, 2.5]),
      startLevel: between([0.55, 0.85]),
    };
  });
  const cast = { list, byId: new Map(list.map(corp => [corp.id, corp])), homes };
  if (casts.size > 8) casts.clear();
  casts.set(seed, cast);
  return cast;
}

function clampUnit(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/** <summary>Every NPC corporation of a galaxy. The same seed always gives the same cast.</summary> */
export function npcCorps(seed: number): readonly NpcCorp[] {
  return castOf(seed).list;
}

/** <summary>One NPC corporation by id, or null when the galaxy has none by that id.</summary> */
export function npcCorpById(seed: number, corpId: string): NpcCorp | null {
  return castOf(seed).byId.get(corpId) ?? null;
}

/** <summary>How strongly a corporation is present in a system: highest near its home and in its own faction's space.</summary> */
export function npcCorpPresence(seed: number, corp: NpcCorp, system: StarSystem): number {
  const distance = lyBetween(castOf(seed).homes.get(corp.id)!, system) / corp.homeRangeLy;
  const affinity = system.factionId === null
    ? corp.factionId === null ? INDEPENDENT_UNCLAIMED_AFFINITY : UNCLAIMED_AFFINITY
    : corp.factionId === null ? INDEPENDENT_AFFINITY
    : corp.factionId === system.factionId ? 1
    : AFFINITY[FACTION_RELATIONS[corp.factionId][system.factionId]];
  const risk = system.security === 'nullsec' ? 1 / (0.5 + corp.caution) : system.security === 'lowsec' ? 1 / (0.75 + corp.caution / 4) : 1;
  return Math.exp(-distance * distance) * affinity * risk;
}

/** <summary>The corporation that trades from a system, picked by presence.</summary>
 * <param name="roll">A number from 0 to 1 that decides among those present.</param>
 */
export function npcCorpAt(seed: number, system: StarSystem, roll: number): NpcCorp {
  const { list } = castOf(seed);
  const weights = list.map(corp => npcCorpPresence(seed, corp, system) ** 1.5);
  let left = roll * weights.reduce((sum, weight) => sum + weight, 0);
  for (let i = 0; i < list.length; i++) {
    left -= weights[i];
    if (left < 0) return list[i];
  }
  return list[weights.indexOf(Math.max(...weights))];
}

/** <summary>The share of its possible routes a corporation runs now.</summary> */
export function npcCorpLevel(state: GameState, corp: NpcCorp): number {
  return state.galaxy.npcCorps?.[corp.id]?.level ?? corp.startLevel;
}

/** <summary>How much contact the player has with a corporation, up to NPC_CONTACT_NEEDED.</summary> */
export function npcCorpContact(state: GameState, corpId: string): number {
  return Math.min(NPC_CONTACT_NEEDED, state.galaxy.npcCorps?.[corpId]?.contact ?? 0);
}

/** <summary>What to call a corporation the player may not have identified: its name, or only whose trader it is.</summary> */
export function npcCorpLabel(state: GameState, corpId: string): string {
  const corp = npcCorpById(state.galaxy.seed, corpId);
  if (!corp) return 'Unidentified trader';
  if (npcCorpKnown(state, corpId)) return corp.name;
  return corp.factionId ? `Unidentified ${FACTION_DEFINITIONS[corp.factionId].shortName} trader` : 'Unidentified independent trader';
}

/** <summary>Whether the player has identified a corporation.</summary> */
export function npcCorpKnown(state: GameState, corpId: string): boolean {
  return npcCorpContact(state, corpId) >= NPC_CONTACT_NEEDED;
}
