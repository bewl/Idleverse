import type { GameState } from '@/types/game.types';
import type { SystemSecurity } from '@/types/galaxy.types';
import { getSystemById } from '@/game/galaxy/galaxy.gen';
import { postMarketDepth } from '@/game/systems/factions/posts';
import { marketProfile, marketSize, type MarketProfile } from '@/game/systems/market/marketStock';
import { LAW_STEP, hasStep, poolSystem } from '@/game/paths/charter.rules';
import { regionMap } from '@/game/paths/places';
import { traderDepth } from '@/game/tree/traderRules';

const PRICE_WAVES = [
  { cycles: 1.0, weight: 0.5 },
  { cycles: 2.0, weight: 0.3 },
  { cycles: 3.5, weight: 0.2 },
] as const;
const REGIONAL_SWING = 0.14;
const LOCAL_JITTER = 0.03;
const SECURITY_PREMIUM: Record<SystemSecurity, number> = { highsec: 0, lowsec: 0.04, nullsec: 0.1 };

interface PriceWave {
  cycles: number;
  weight: number;
  cos: number;
  sin: number;
  phase: number;
}

const waves = new Map<string, readonly PriceWave[]>();
const roleLeans = new Map<number, Map<string, Map<string, number>>>();
const LEANS_FOR_SEEDS = 4;

function hashUnit(...parts: Array<string | number>): number {
  let h = 0x811c9dc5;
  for (const part of parts) {
    const text = String(part);
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x9e3779b9) >>> 0;
    h = Math.imul(h ^ 0x2f, 0xbf58476d) >>> 0;
  }
  h = Math.imul(h ^ (h >>> 15), 0x94d049bb) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  return h / 0x100000000;
}

/**
 * <summary>A system's standing price lean for a good: what it pays with normal stock on its shelves. Leans drift smoothly across the galaxy in broad regional waves, so neighbours price a good alike and distant regions differ; a small local jitter keeps neighbours from matching exactly, and riskier space pays a premium. The regional part, getRoleLean, decides whether the system makes or uses the good; the premium only raises what it pays.</summary>
 * <returns>Roughly 0.83 to 1.27; stable for a galaxy seed.</returns>
 */
export function getDemandMultiplier(
  galaxySeed: number,
  systemId:   string,
  resourceId: string,
): number {
  const system = getSystemById(galaxySeed, systemId);
  return getRoleLean(galaxySeed, systemId, resourceId) + SECURITY_PREMIUM[system.security];
}

/**
 * <summary>The regional part of a system's price lean for a good, without the premium riskier space pays. It decides the system's role: below 1 it makes more of the good than it uses, above 1 it uses more than it makes.</summary>
 * <returns>Roughly 0.83 to 1.17; stable for a galaxy seed.</returns>
 */
export function getRoleLean(
  galaxySeed: number,
  systemId:   string,
  resourceId: string,
): number {
  let bySystem = roleLeans.get(galaxySeed);
  if (!bySystem) {
    if (roleLeans.size >= LEANS_FOR_SEEDS) roleLeans.clear();
    roleLeans.set(galaxySeed, bySystem = new Map());
  }
  let byGood = bySystem.get(systemId);
  if (!byGood) bySystem.set(systemId, byGood = new Map());
  let lean = byGood.get(resourceId);
  if (lean === undefined) byGood.set(resourceId, lean = workOutRoleLean(galaxySeed, systemId, resourceId));
  return lean;
}

function wavesOf(galaxySeed: number, resourceId: string): readonly PriceWave[] {
  const key = `${galaxySeed}|${resourceId}`;
  let known = waves.get(key);
  if (!known) {
    known = PRICE_WAVES.map((wave, index) => {
      const angle = hashUnit(galaxySeed, resourceId, 'angle', index) * Math.PI * 2;
      return { ...wave, cos: Math.cos(angle), sin: Math.sin(angle), phase: hashUnit(galaxySeed, resourceId, 'phase', index) * Math.PI * 2 };
    });
    waves.set(key, known);
  }
  return known;
}

function workOutRoleLean(galaxySeed: number, systemId: string, resourceId: string): number {
  const system = getSystemById(galaxySeed, systemId);
  let field = 0;
  for (const wave of wavesOf(galaxySeed, resourceId)) {
    const along = system.x * wave.cos + system.y * wave.sin;
    field += wave.weight * Math.sin(along * wave.cycles * Math.PI * 2 + wave.phase);
  }
  const jitter = hashUnit(galaxySeed, systemId, resourceId) * 2 - 1;
  return 1 + REGIONAL_SWING * field + LOCAL_JITTER * jitter;
}

/** <summary>The most the One market law multiplies the Outpost's market by to stand in for the whole region.</summary> */
export const POOL_MAX_FACTOR = 10;

/** <summary>What the first Free port step multiplies stock by.</summary> */
export const PORT_DEPTH = 1.4;

/** <summary>A system's standing price lean in the current game: its own, or the Outpost's under the One market law.</summary> */
export function localLean(state: GameState, systemId: string, resourceId: string): number {
  return getDemandMultiplier(state.galaxy.seed, poolSystem(state, systemId), resourceId);
}

function poolFactor(state: GameState, poolId: string): number {
  const { seed } = state.galaxy;
  const systems = regionMap(seed).get(getSystemById(seed, poolId).regionIndex) ?? [];
  return Math.min(POOL_MAX_FACTOR, systems.reduce((sum, system) => sum + marketSize(seed, system.id), 0) / marketSize(seed, poolId));
}

/** <summary>A system's market for a good in the current game: what it makes and uses each hour and the stock it holds when left alone. A working corporation Depot or Outpost deepens it, and so do a charter's first Free port step and skills. Under the One market law every system of a region gets the Outpost's market, grown to stand for them all.</summary> */
export function getMarketProfile(state: GameState, resourceId: string, placeId: string): MarketProfile {
  const systemId = poolSystem(state, placeId);
  const pooled = hasStep(state, placeId, 'port', LAW_STEP);
  const base = state.systems.market.prices[resourceId] ?? 0;
  const lean = base > 0 ? getRoleLean(state.galaxy.seed, systemId, resourceId) : 1;
  const profile = marketProfile(state.galaxy.seed, systemId, resourceId, base, lean);
  const depth = postMarketDepth(state, systemId) * (hasStep(state, systemId, 'port', 1) ? PORT_DEPTH : 1) * (pooled ? poolFactor(state, systemId) : 1) * traderDepth(state, systemId);
  return depth === 1 ? profile : { producesPerHour: profile.producesPerHour * depth, usesPerHour: profile.usesPerHour * depth, normalStock: profile.normalStock * depth };
}
