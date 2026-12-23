import type { GalaxyState, MarketStockEntry, SystemSecurity } from '@/types/galaxy.types';
import { getSystemById } from '@/game/galaxy/galaxy.gen';

/** <summary>A market holds this many hours of its goods' throughput when nobody is trading it.</summary> */
export const NORMAL_STOCK_HOURS = 2;

/** <summary>How strongly price answers to stock: price scales with (normal stock ÷ stock) to this power.</summary> */
export const STOCK_PRICE_ELASTICITY = 0.5;

/** <summary>Sets how many units a market moves per hour; cheaper goods move more units, pricier goods more marks.</summary> */
export const MARKET_THROUGHPUT_FACTOR = 450_000;

/** <summary>Local prices never fall below this share of the base price.</summary> */
export const PRICE_FLOOR_FACTOR = 0.6;

/** <summary>Local prices never rise above this share of the base price.</summary> */
export const PRICE_CAP_FACTOR = 1.4;

const ROLE_SPAN = 0.25;
const ROLE_LIMIT = 0.85;
const SETTLED_SHARE = 0.0002;
const SETTLED_UNITS = 0.5;
const MARKET_SIZE_RANGE: Record<SystemSecurity, readonly [number, number]> = {
  highsec: [0.6, 2.2],
  lowsec: [0.25, 1.0],
  nullsec: [0.08, 0.45],
};
/** <summary>Market sizes below this are outposts.</summary> */
export const OUTPOST_BELOW = 0.3;
/** <summary>Market sizes from this up are hubs.</summary> */
export const HUB_FROM = 1.1;

/** <summary>How big a system's market is: an outpost a single ship can sway, a town, or a hub that takes a fleet to move.</summary> */
export type MarketTier = 'outpost' | 'town' | 'hub';

const marketSizes = new Map<number, Map<string, number>>();
const SIZES_FOR_SEEDS = 4;

/**
 * <summary>A system's market size, the multiplier on how many units its markets move. Safe space holds the big hubs; Dim space and Dark space hold smaller towns and outposts. Sizes spread evenly on a log scale within each security band, fixed for a galaxy seed.</summary>
 * <returns>From 0.08 for the smallest Dark space outpost to 2.2 for the largest Lit space hub.</returns>
 */
export function marketSize(galaxySeed: number, systemId: string): number {
  let sizes = marketSizes.get(galaxySeed);
  if (!sizes) {
    if (marketSizes.size >= SIZES_FOR_SEEDS) marketSizes.clear();
    marketSizes.set(galaxySeed, sizes = new Map());
  }
  let size = sizes.get(systemId);
  if (size === undefined) {
    const [smallest, largest] = MARKET_SIZE_RANGE[getSystemById(galaxySeed, systemId).security];
    size = smallest * Math.pow(largest / smallest, hashUnit(galaxySeed, systemId, 'market-size'));
    sizes.set(systemId, size);
  }
  return size;
}

/** <summary>The tier a market size falls in.</summary> */
export function marketTier(size: number): MarketTier {
  if (size < OUTPOST_BELOW) return 'outpost';
  return size < HUB_FROM ? 'town' : 'hub';
}

/** <summary>How one system's market for one good behaves: what it makes and uses each hour, and the stock it holds when left alone.</summary> */
export interface MarketProfile {
  producesPerHour: number;
  usesPerHour: number;
  normalStock: number;
}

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
 * <summary>A system's market for a good. Its standing price lean decides its role: systems that price a good low make more of it than they use, systems that price it high use more than they make. Its market size, as marketSize gives it, sets how many units it moves.</summary>
 * <param name="lean">The system's role lean for the good, as getRoleLean gives it.</param>
 * <param name="basePrice">The good's base price; 0 or less gives an empty market.</param>
 */
export function marketProfile(galaxySeed: number, systemId: string, resourceId: string, basePrice: number, lean: number): MarketProfile {
  if (basePrice <= 0) return { producesPerHour: 0, usesPerHour: 0, normalStock: 0 };
  const size = marketSize(galaxySeed, systemId);
  const throughput = (MARKET_THROUGHPUT_FACTOR / Math.sqrt(basePrice)) * size;
  const role = Math.max(-ROLE_LIMIT, Math.min(ROLE_LIMIT, (lean - 1) / ROLE_SPAN));
  return {
    producesPerHour: (throughput * (1 - role)) / 2,
    usesPerHour: (throughput * (1 + role)) / 2,
    normalStock: throughput * NORMAL_STOCK_HOURS,
  };
}

function recoveryPerHour(profile: MarketProfile, units: number, target: number): number {
  if (profile.normalStock <= 0) return 0;
  return (units < target ? profile.producesPerHour : profile.usesPerHour) / profile.normalStock;
}

/**
 * <summary>Units on hand now. A market nobody has traded holds its target stock; after a trade, the market sits off its target by what the trade moved, and production refills a shortfall and use drains a surplus, both easing back toward the target. A target that moves after the trade, as when a market event begins, moves the stock with it.</summary>
 * <param name="entry">The stock recorded at the last trade, or undefined when the market has not been traded.</param>
 * <param name="target">The stock the market settles at: its normal stock, shifted when local industry is short of or flush with inputs or a market event is under way.</param>
 */
export function stockAt(profile: MarketProfile, entry: MarketStockEntry | undefined, nowMs: number, target: number = profile.normalStock): number {
  if (!entry) return target;
  const hours = Math.max(0, nowMs - entry.at) / 3_600_000;
  const gap = entry.units - (entry.target ?? target);
  return Math.max(0, target + gap * Math.exp(-recoveryPerHour(profile, target + gap, target) * hours));
}

/**
 * <summary>How stock moves price: scarce stock raises it and surplus lowers it.</summary>
 * <param name="stockShare">Stock as a share of normal stock: 1 is normal, 0.5 is half, 2 is double.</param>
 * <returns>The price multiplier; very large when the shelves are empty.</returns>
 */
export function stockPriceFactor(stockShare: number): number {
  if (stockShare <= 0.001) return 1000;
  return Math.pow(stockShare, -STOCK_PRICE_ELASTICITY);
}

/** <summary>Keeps a raw local price within the floor and cap around the base price, rounded to the hundredth of an marks so cheap goods keep fine price steps.</summary>
 * <param name="span">How far prices swing from base, as a share.</param>
 */
export function clampLocalPrice(basePrice: number, raw: number, span: number = PRICE_CAP_FACTOR - 1): number {
  return roundToCents(Math.max(basePrice * (1 - span), Math.min(basePrice * (1 + span), raw)));
}

/** <summary>Rounds an marks amount to the hundredth of an marks.</summary> */
export function roundToCents(amount: number): number {
  return Math.round(amount * 100) / 100;
}

/**
 * <summary>Records a trade against a market's stock: buying takes units off the shelves, selling adds them.</summary>
 * <param name="unitsDelta">Units added to the market; negative when buying from it.</param>
 * <param name="target">The stock the market settles at, as stockAt takes it.</param>
 * <returns>The galaxy with the new stock recorded at nowMs.</returns>
 */
export function recordStockTrade(
  galaxy: GalaxyState,
  profile: MarketProfile,
  systemId: string,
  resourceId: string,
  unitsDelta: number,
  nowMs: number,
  target: number = profile.normalStock,
): GalaxyState {
  const current = stockAt(profile, galaxy.marketStock?.[systemId]?.[resourceId], nowMs, target);
  const units = Math.max(0, current + unitsDelta);
  return {
    ...galaxy,
    marketStock: {
      ...galaxy.marketStock,
      [systemId]: {
        ...(galaxy.marketStock?.[systemId] ?? {}),
        [resourceId]: { units, at: nowMs, target },
      },
    },
  };
}

/**
 * <summary>Forgets markets whose stock has eased back to within half a unit, or 0.02%, of their target, so the save only keeps markets still feeling a trade.</summary>
 * <param name="marketOf">Gives a market's profile and target stock.</param>
 * <returns>The same galaxy object when nothing settled.</returns>
 */
export function forgetSettledStock(
  galaxy: GalaxyState,
  marketOf: (systemId: string, resourceId: string) => { profile: MarketProfile; target: number },
  nowMs: number,
): GalaxyState {
  const stock = galaxy.marketStock;
  if (!stock) return galaxy;
  let next: Record<string, Record<string, MarketStockEntry>> | null = null;
  for (const [systemId, goods] of Object.entries(stock)) {
    for (const [resourceId, entry] of Object.entries(goods)) {
      const { profile, target } = marketOf(systemId, resourceId);
      const now = stockAt(profile, entry, nowMs, target);
      if (profile.normalStock > 0 && Math.abs(now - target) > Math.max(SETTLED_UNITS, profile.normalStock * SETTLED_SHARE)) continue;
      next ??= Object.fromEntries(Object.entries(stock).map(([id, record]) => [id, { ...record }]));
      delete next[systemId][resourceId];
      if (Object.keys(next[systemId]).length === 0) delete next[systemId];
    }
  }
  return next ? { ...galaxy, marketStock: next } : galaxy;
}
