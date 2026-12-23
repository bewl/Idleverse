import { licenceStep } from '@/game/licences/licences.logic';
import { noteIsk } from '@/game/history/ledger';
import { isQuiet } from '@/game/paths/charter.rules';
import { treeValue } from '@/game/tree/effects';
import { holderOf } from '@/game/paths/places';
import type { GameState } from '@/types/game.types';
import type { OutpostState, PostStash } from '@/types/faction.types';
import { unitVolumeM3, unitsThatFit } from '@/game/resources/cargoVolume';
import type { StarSystem } from '@/types/galaxy.types';
import { GALAXY_WIDTH_LY, generateGalaxy, getSystemById } from '@/game/galaxy/galaxy.gen';
import { computeFleetCombatRating } from '@/game/systems/combat/combat.logic';

/** <summary>A post's tier: a Relay foothold, a Depot with a market the corporation trades on, or a full Outpost.</summary> */
export type PostTier = 1 | 2 | 3;

/** <summary>How a post tier is named and what it costs to reach it: marks under "credits" plus goods.</summary> */
export const POST_TIERS: Record<PostTier, { name: string; cost: Readonly<Record<string, number>> }> = {
  1: { name: 'Relay', cost: { credits: 200_000, 'hull-plate': 20, 'sensor-cluster': 10 } },
  2: { name: 'Depot', cost: { credits: 1_000_000, ferrite: 3_000, isorium: 1_000, 'hull-plate': 30, 'condenser-coil': 10 } },
  3: { name: 'Outpost', cost: { credits: 3_000_000, 'pos-core': 1 } },
};

/** <summary>How far a post sees, in light-years: it charts every system this close when anchored, and a working post forecasts market events this close.</summary> */
export const POST_REACH_LY = 10;

/** <summary>How far a Dark space post sees, in light-years.</summary> */
export const POST_NULLSEC_REACH_LY = 15;

/** <summary>How much more a Dark space post deepens its market: the extra depth over normal is multiplied by this.</summary> */
export const POST_NULLSEC_DEPTH_BOOST = 1.5;

/** <summary>How far ahead a working post forecasts market events within its reach, in hours.</summary> */
export const POST_FORECAST_HOURS = 6;

/** <summary>The share of what a post cost that counts toward net worth.</summary> */
export const POST_NET_WORTH_SHARE = 0.5;

/** <summary>The combat rating a fleet parked at a post needs to guard it.</summary> */
export const POST_GUARD_MIN_RATING = 50;

/** <summary>What each guarding fleet multiplies a post's raid chance by.</summary> */
export const POST_GUARD_RAID_FACTOR = 0.5;

/** <summary>What a working post multiplies its system's market depth by: how much stock it holds and moves.</summary> */
export const POST_MARKET_DEPTH: Record<PostTier, number> = { 1: 1, 2: 1.4, 3: 1.8 };

/** <summary>How much a post of each tier can store for trade routes, in cubic metres. A Relay stores nothing.</summary> */
export const POST_STORAGE_M3: Record<PostTier, number> = { 1: 0, 2: 60_000, 3: 240_000 };

/** <summary>The manufacturing speed each working Outpost adds across the corp.</summary> */
export const POST_MANUFACTURING_BONUS = 0.1;

/** <summary>The standing with a Lit system's faction needed before the corporation may anchor or upgrade a post there.</summary> */
export const POST_HIGHSEC_STANDING = 250;

/** <summary>The chance, each hour, that raiders hit a working Dark space post.</summary> */
export const POST_RAID_CHANCE_PER_HOUR = 1 / 72;

/** <summary>The share of a tier's marks cost that repairing a raided post of that tier costs.</summary> */
export const POST_REPAIR_SHARE = 0.25;

const HOUR_MS = 3_600_000;
const RAID_CATCH_UP_HOURS = 24 * 14;

/** <summary>What anchoring, upgrading or repairing a post in a system would do, what it costs and what stands in the way.</summary> */
export interface PostPlan {
  /** <summary>The step on offer: anchor a new Relay, upgrade to the next tier, repair a raided post, or nothing when the post is complete.</summary> */
  action: 'anchor' | 'upgrade' | 'repair' | null;
  /** <summary>The tier the post reaches; for a repair, its current tier.</summary> */
  tier: PostTier | null;
  cost: Readonly<Record<string, number>>;
  /** <summary>Reasons the step cannot be taken now, in plain words; empty when it can.</summary> */
  blockers: string[];
  /** <summary>Goods the corporation is short of for the step, with how many more are needed.</summary> */
  missing: Readonly<Record<string, number>>;
}

/** <summary>A post's tier. Outposts anchored before tiers existed were made from an Outpost Core, so they count as full Outposts.</summary> */
export function postTier(post: OutpostState): PostTier {
  return post.tier ?? 3;
}

/** <summary>What a post is called at its tier, such as "Vale Depot".</summary> */
export function postName(systemName: string, tier: PostTier): string {
  return `${systemName} ${POST_TIERS[tier].name}`;
}

/** <summary>Whether a post is working: anchored and not damaged by a raid.</summary> */
export function postWorking(post: OutpostState | null | undefined): post is OutpostState {
  return !!post && !post.damagedAt;
}

/** <summary>The corporation's post in a system while it is working, or null.</summary> */
export function workingPostAt(state: GameState, systemId: string): OutpostState | null {
  const post = state.systems.factions.outposts?.[systemId];
  return postWorking(post) ? post : null;
}

/** <summary>How many posts the corporation may hold: one for each step of the Posts licence.</summary> */
export function postSlots(state: GameState): number {
  return licenceStep(state, 'posts');
}

/** <summary>How many posts the corporation holds.</summary> */
export function postCount(state: GameState): number {
  return Object.keys(state.systems.factions.outposts ?? {}).length;
}

/** <summary>How far a post in a system sees, in light-years: farther in Dark space.</summary> */
export function postReachLy(system: StarSystem): number {
  return system.security === 'nullsec' ? POST_NULLSEC_REACH_LY : POST_REACH_LY;
}

/** <summary>What a post of a tier multiplies its system's market depth by: more in Dark space and with skills.</summary> */
export function postTierDepth(state: GameState, tier: PostTier, security: StarSystem['security']): number {
  return 1 + (POST_MARKET_DEPTH[tier] - 1) * (security === 'nullsec' ? POST_NULLSEC_DEPTH_BOOST : 1) * Math.max(0, 1 + treeValue(state, 'postDepth'));
}

/** <summary>What a working post multiplies its system's market depth by; 1 without one.</summary> */
export function postMarketDepth(state: GameState, systemId: string): number {
  const post = workingPostAt(state, systemId);
  return post ? postTierDepth(state, postTier(post), getSystemById(state.galaxy.seed, systemId).security) : 1;
}

/** <summary>The working posts and how far each sees, for forecasting market events.</summary> */
export function postWatchAreas(state: GameState): Array<{ post: OutpostState; system: StarSystem; reachLy: number }> {
  return Object.values(state.systems.factions.outposts ?? {})
    .filter(postWorking)
    .map(post => {
      const system = getSystemById(state.galaxy.seed, post.systemId);
      return { post, system, reachLy: postReachLy(system) };
    });
}

/** <summary>What the corporation's posts add to net worth: half of what each tier reached cost, with goods at their base price, plus the goods in their storage at base price.</summary> */
export function postNetWorth(state: GameState): number {
  const prices = state.systems.market.prices;
  let total = 0;
  for (const post of Object.values(state.systems.factions.outposts ?? {})) {
    for (const tier of [1, 2, 3] as const) {
      if (tier > postTier(post)) break;
      for (const [id, amount] of Object.entries(POST_TIERS[tier].cost)) total += amount * (id === 'credits' ? 1 : prices[id] ?? 0);
    }
  }
  let stored = 0;
  for (const post of Object.values(state.systems.factions.outposts ?? {})) {
    for (const [id, stash] of Object.entries(post.storage ?? {})) stored += stash.units * (prices[id] ?? 0);
  }
  return total * POST_NET_WORTH_SHARE + stored;
}

/** <summary>Fleets parked at a post with combat rating enough to guard it.</summary> */
export function postGuards(state: GameState, systemId: string): number {
  return Object.values(state.systems.fleet.fleets)
    .filter(fleet => fleet.currentSystemId === systemId && !fleet.fleetOrder && !fleet.awayUntil && fleet.shipIds.length > 0 && computeFleetCombatRating(state, fleet.id) >= POST_GUARD_MIN_RATING)
    .length;
}

/** <summary>The chance each hour that raiders hit a post in a system: zero outside Dark space and where a charter rules raids out, halved by each guarding fleet.</summary> */
export function postRaidChance(state: GameState, systemId: string): number {
  if (getSystemById(state.galaxy.seed, systemId).security !== 'nullsec' || isQuiet(state, systemId, 'raids')) return 0;
  return POST_RAID_CHANCE_PER_HOUR * Math.pow(POST_GUARD_RAID_FACTOR, postGuards(state, systemId));
}

/** <summary>The manufacturing speed the corporation's working Outposts add together.</summary> */
export function postManufacturingBonus(state: GameState): number {
  let bonus = 0;
  for (const post of Object.values(state.systems.factions.outposts ?? {})) {
    if (postWorking(post) && postTier(post) === 3) bonus += POST_MANUFACTURING_BONUS;
  }
  return bonus;
}

/** <summary>Systems where the corporation can trade by hand besides where it is: its working Depots and Outposts.</summary> */
export function tradingPostSystems(state: GameState): string[] {
  return Object.values(state.systems.factions.outposts ?? {})
    .filter(post => postWorking(post) && postTier(post) >= 2)
    .map(post => post.systemId);
}

/** <summary>The corporation's post in a system when routes can load and unload there now: a working Depot or Outpost.</summary> */
export function stashPostAt(state: GameState, systemId: string): OutpostState | null {
  const post = workingPostAt(state, systemId);
  return post && postTier(post) >= 2 ? post : null;
}

/** <summary>What a post holds of a good; zero units when it holds none.</summary> */
export function postStash(post: OutpostState | null | undefined, resourceId: string): PostStash {
  return post?.storage?.[resourceId] ?? { units: 0, cost: 0 };
}

/** <summary>The cubic metres a post's storage is using.</summary> */
export function postStorageUsedM3(post: OutpostState): number {
  return Object.entries(post.storage ?? {}).reduce((sum, [id, stash]) => sum + stash.units * unitVolumeM3(id), 0);
}

/** <summary>How many more units of a good fit in a post's storage.</summary> */
export function postStashRoom(post: OutpostState, resourceId: string): number {
  return unitsThatFit(Math.max(0, POST_STORAGE_M3[postTier(post)] - postStorageUsedM3(post)), resourceId);
}

/**
 * <summary>Adds goods to a post's storage, or takes them out with negative units, carrying their cost along.</summary>
 * <param name="cost">What the units added cost; ignored when taking units out, which take their share of the stored cost.</param>
 * <returns>The new state and the cost of the units moved.</returns>
 */
export function moveStash(state: GameState, systemId: string, resourceId: string, units: number, cost = 0): { state: GameState; cost: number } {
  const post = state.systems.factions.outposts?.[systemId];
  if (!post || units === 0) return { state, cost: 0 };
  const held = postStash(post, resourceId);
  const moved = units > 0 ? cost : held.units > 0 ? -held.cost * Math.min(1, -units / held.units) : 0;
  const next: PostStash = { units: Math.max(0, held.units + units), cost: Math.max(0, held.cost + moved) };
  const storage = { ...(post.storage ?? {}) };
  if (next.units < 1e-6) delete storage[resourceId];
  else storage[resourceId] = next;
  const outposts = { ...state.systems.factions.outposts, [systemId]: { ...post, storage } };
  return {
    state: { ...state, systems: { ...state.systems, factions: { ...state.systems.factions, outposts } } },
    cost: Math.abs(moved),
  };
}

/** <summary>What anchoring or upgrading a post to a tier costs, with the corporation's skills.</summary> */
export function postTierCost(state: GameState, tier: PostTier): Readonly<Record<string, number>> {
  const { cost } = POST_TIERS[tier];
  const cut = treeValue(state, 'postCost');
  return cut === 0 ? cost : { ...cost, credits: Math.round((cost.credits ?? 0) * (1 - cut)) };
}

/** <summary>What repairing a raided post of a tier costs, with the corporation's skills.</summary> */
export function postRepairCost(state: GameState, tier: PostTier): Record<string, number> {
  return { credits: Math.round((postTierCost(state, tier).credits ?? 0) * POST_REPAIR_SHARE) };
}

function missingFor(state: GameState, cost: Readonly<Record<string, number>>): Record<string, number> {
  const missing: Record<string, number> = {};
  for (const [id, amount] of Object.entries(cost)) {
    const short = amount - Math.floor(state.resources[id] ?? 0);
    if (short > 0) missing[id] = short;
  }
  return missing;
}

function fleetPresent(state: GameState, systemId: string): boolean {
  return Object.values(state.systems.fleet.fleets).some(fleet => fleet.currentSystemId === systemId && fleet.shipIds.length > 0 && !fleet.fleetOrder);
}

function standingBlocker(state: GameState, system: StarSystem): string | null {
  const factionId = holderOf(state, system);
  if (system.security !== 'highsec' || !factionId) return null;
  const standing = state.systems.factions.rep[factionId] ?? 0;
  return standing >= POST_HIGHSEC_STANDING ? null : `Needs ${POST_HIGHSEC_STANDING} standing with the system's faction (you have ${Math.round(standing)})`;
}

/** <summary>The next step for a post in a system: anchor, upgrade or repair, with its cost and anything blocking it.</summary> */
export function planPost(state: GameState, systemId: string): PostPlan {
  const system = getSystemById(state.galaxy.seed, systemId);
  const post = state.systems.factions.outposts?.[systemId] ?? null;
  const charted = systemId === state.galaxy.currentSystemId || !!state.galaxy.visitedSystems?.[systemId];
  if (post?.damagedAt) {
    const cost = postRepairCost(state, postTier(post));
    const missing = missingFor(state, cost);
    return { action: 'repair', tier: postTier(post), cost, missing, blockers: Object.keys(missing).length > 0 ? ['Not enough marks'] : [] };
  }
  if (post && postTier(post) >= 3) return { action: null, tier: null, cost: {}, missing: {}, blockers: [] };
  const tier = (post ? postTier(post) + 1 : 1) as PostTier;
  const cost = postTierCost(state, tier);
  const missing = missingFor(state, cost);
  const blockers: string[] = [];
  if (!charted) blockers.push('Chart the system first');
  if (!post) {
    if (postSlots(state) === 0) blockers.push('Needs the Posts licence');
    else if (postCount(state) >= postSlots(state)) blockers.push('Every post slot is in use. Each step of the Posts licence adds one');
  }
  if (!fleetPresent(state, systemId)) blockers.push('A fleet must be parked here');
  const standing = standingBlocker(state, system);
  if (standing) blockers.push(standing);
  if (Object.keys(missing).length > 0) blockers.push('Not enough materials');
  return { action: post ? 'upgrade' : 'anchor', tier, cost, missing, blockers };
}

function pay(state: GameState, cost: Readonly<Record<string, number>>): GameState['resources'] {
  const resources = { ...state.resources };
  for (const [id, amount] of Object.entries(cost)) resources[id] = (resources[id] ?? 0) - amount;
  return resources;
}

function chartAround(state: GameState, system: StarSystem): Record<string, boolean> {
  const visited = { ...(state.galaxy.visitedSystems ?? {}) };
  const reach = postReachLy(system) / GALAXY_WIDTH_LY;
  for (const other of generateGalaxy(state.galaxy.seed)) {
    if (Math.hypot(other.x - system.x, other.y - system.y) <= reach) visited[other.id] = true;
  }
  return visited;
}

/**
 * <summary>Takes the next step for a post in a system: anchors a Relay, which charts every system within reach, upgrades it a tier, or repairs it after a raid.</summary>
 * <returns>The new state, or null when the step is blocked.</returns>
 */
export function advancePost(state: GameState, systemId: string, nowMs: number = state.lastUpdatedAt): GameState | null {
  const plan = planPost(state, systemId);
  if (!plan.action || !plan.tier || plan.blockers.length > 0) return null;
  const system = getSystemById(state.galaxy.seed, systemId);
  const factions = state.systems.factions;
  const existing = factions.outposts?.[systemId];
  const post: OutpostState = plan.action === 'repair' && existing
    ? { ...existing, damagedAt: null }
    : {
      id: existing?.id ?? `outpost-${systemId}`,
      systemId,
      name: postName(system.name, plan.tier),
      builtAt: existing?.builtAt ?? nowMs,
      level: plan.tier,
      storageBonus: existing?.storageBonus ?? 0,
      tier: plan.tier,
      damagedAt: null,
    };
  return {
    ...noteIsk(state, 'posts', -(plan.cost.credits ?? 0), { systemId }),
    resources: pay(state, plan.cost),
    galaxy: plan.action === 'anchor' ? { ...state.galaxy, visitedSystems: chartAround(state, system) } : state.galaxy,
    systems: { ...state.systems, factions: { ...factions, outposts: { ...factions.outposts, [systemId]: post } } },
  };
}

function raidRoll(postId: string, hour: number): number {
  let h = 2166136261;
  for (const ch of `${postId}|${hour}|raid`) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/**
 * <summary>Raiders strike working Dark space posts by the hour, on a fixed schedule per post; each fleet guarding a post halves its chance. A raided post stops working until repaired; it is never destroyed.</summary>
 * <param name="fromMs">The game time the previous tick ended.</param>
 * <param name="toMs">The game time this tick ends.</param>
 * <returns>The new state and the posts raided in this span.</returns>
 */
export function tickPostRaids(state: GameState, fromMs: number, toMs: number): { state: GameState; raided: OutpostState[] } {
  const posts = state.systems.factions.outposts ?? {};
  const firstHour = Math.max(Math.floor(fromMs / HOUR_MS) + 1, Math.floor(toMs / HOUR_MS) - RAID_CATCH_UP_HOURS);
  const lastHour = Math.floor(toMs / HOUR_MS);
  if (lastHour < firstHour) return { state, raided: [] };
  const raided: OutpostState[] = [];
  let next: Record<string, OutpostState> | null = null;
  for (const post of Object.values(posts)) {
    if (!postWorking(post)) continue;
    const chance = postRaidChance(state, post.systemId);
    if (chance <= 0) continue;
    for (let hour = Math.max(firstHour, Math.floor(post.builtAt / HOUR_MS) + 1); hour <= lastHour; hour++) {
      if (raidRoll(post.id, hour) < chance) {
        const hit = { ...post, damagedAt: hour * HOUR_MS };
        next = { ...(next ?? posts), [post.systemId]: hit };
        raided.push(hit);
        break;
      }
    }
  }
  if (!next) return { state, raided };
  return { state: { ...state, systems: { ...state.systems, factions: { ...state.systems.factions, outposts: next } } }, raided };
}
