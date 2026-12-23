import { payIsk } from '@/game/history/ledger';
import type { Anomaly, AnomalyType, GameState } from '@/types/game.types';
import type { PathNews, SiteChain } from '@/types/paths.types';
import type { StarSystem, SystemSecurity } from '@/types/galaxy.types';
import { earnInfluence, hasStep } from '@/game/paths/charter.rules';
import { systemOf, systemsWithin } from '@/game/paths/places';
import { countPath, pathsOf, rankOpens, withPaths } from '@/game/paths/ranks';
import { CHAIN_XP, earnXp } from '@/game/tree/build';
import { treeValue } from '@/game/tree/effects';
import { randInt, randPick, rngFor } from '@/game/utils/prng';

/** <summary>The chance that a worked site points to a chain.</summary> */
export const CHAIN_CHANCE = 0.25;

/** <summary>The most chains open at once.</summary> */
export const MAX_CHAINS = 3;

/** <summary>What each step of a chain adds to its loot, as a share of an ordinary site's.</summary> */
export const CHAIN_LOOT_STEP = 0.75;

/** <summary>Marks the last site of a chain pays, by security and for each step the chain had.</summary> */
export const CHAIN_END_PAY: Readonly<Record<SystemSecurity, number>> = { highsec: 6_000, lowsec: 12_000, nullsec: 24_000 };

/** <summary>Influence a finished chain earns in the region it ends in.</summary> */
export const CHAIN_INFLUENCE = 3;

/** <summary>The most chains the corporation can have open at once, with its skills.</summary> */
export function maxChains(state: GameState): number {
  return MAX_CHAINS + treeValue(state, 'chainMax');
}

/** <summary>What the loot of a chain's site is multiplied by, with the corporation's skills.</summary>
 * <param name="step">The site, counted from 1.</param>
 */
export function chainLootScale(state: GameState, step: number, steps: number): number {
  return (1 + CHAIN_LOOT_STEP * (step - 1) + (step === steps ? CHAIN_LOOT_STEP : 0)) * (1 + treeValue(state, 'chainLoot'));
}

/** <summary>What the end of a chain pays for each site it had, with the corporation's skills.</summary> */
export function chainPay(state: GameState, security: SystemSecurity): number {
  return Math.round(CHAIN_END_PAY[security] * (1 + treeValue(state, 'chainPay')));
}

const NEXT_JUMPS = 5;
const SECURITY_LEVEL: Record<SystemSecurity, number> = { highsec: 0, lowsec: 1, nullsec: 2 };
const NAMES = ['Lantern', 'Hollow Crown', 'Third Sister', 'Glass Tide', 'Long Winter', 'Cartographer', 'Silent Choir', 'Ember Gate', 'Lost Meridian', 'Paper Moon'];
const SITE_NAMES = ['Buried Relay', 'Sealed Archive', 'Drifting Vault', 'Broken Observatory', 'Quiet Foundry'];

/** <summary>The chains the corporation is following.</summary> */
export function openChains(state: GameState): readonly SiteChain[] {
  return pathsOf(state).chains ?? [];
}

/** <summary>The id of the site a chain waits at.</summary> */
export function chainSiteId(chain: SiteChain): string {
  return `${chain.id}-${chain.step}`;
}

function siteType(state: GameState, chain: SiteChain, rng: () => number): AnomalyType {
  const system = systemOf(state.galaxy.seed, chain.systemId);
  if (chain.step === chain.steps && system && system.security !== 'highsec' && hasStep(state, system, 'survey', 3)) return 'combat-site';
  const open: AnomalyType[] = [];
  if (state.unlocks['loot-relic-sites']) open.push('relic-site');
  if (state.unlocks['loot-data-sites']) open.push('data-site');
  return open.length > 0 ? randPick(rng, open) : 'ore-pocket';
}

function nextPlace(state: GameState, from: StarSystem, step: number, steps: number, rng: () => number): StarSystem | null {
  const wanted = step >= steps ? 2 : step / steps > 0.5 ? 1 : 0;
  const near = systemsWithin(state.galaxy.seed, from.id, NEXT_JUMPS - treeValue(state, 'chainNear')).filter(system => system.id !== from.id);
  if (near.length === 0) return null;
  const level = Math.max(SECURITY_LEVEL[from.security], wanted);
  for (let at = level; at >= 0; at--) {
    const pool = near.filter(system => SECURITY_LEVEL[system.security] === at);
    if (pool.length > 0) return randPick(rng, pool);
  }
  return randPick(rng, near);
}

function place(state: GameState, chain: SiteChain): GameState {
  const rng = rngFor(state.galaxy.seed, `${chainSiteId(chain)}-site`);
  const last = chain.step === chain.steps;
  const site: Anomaly = {
    id: chainSiteId(chain),
    systemId: chain.systemId,
    type: siteType(state, chain, rng),
    name: `${chain.name}: ${randPick(rng, SITE_NAMES)}`,
    signatureRadius: 20,
    scanProgress: 100,
    revealed: true,
    depleted: false,
    bonusExpiresAt: null,
    linkedSystemId: null,
    massRemaining: null,
    expiresAt: null,
    lootScale: 1 + CHAIN_LOOT_STEP * (chain.step - 1) + (last ? CHAIN_LOOT_STEP : 0),
  };
  const there = (state.galaxy.anomalies[chain.systemId] ?? []).filter(anomaly => anomaly.id !== site.id);
  return { ...state, galaxy: { ...state.galaxy, anomalies: { ...state.galaxy.anomalies, [chain.systemId]: [...there, site] } } };
}

function startChain(state: GameState, workedId: string, systemId: string, nowMs: number): { state: GameState; news: PathNews[] } {
  const rng = rngFor(state.galaxy.seed, `chain-${workedId}`);
  const from = systemOf(state.galaxy.seed, systemId);
  if (!from || rng() >= CHAIN_CHANCE * (1 + treeValue(state, 'chainChance')) || openChains(state).length >= maxChains(state)) return { state, news: [] };
  const steps = (hasStep(state, from, 'survey', 2) ? randInt(rng, 5, 8) : randInt(rng, 3, 5)) + treeValue(state, 'chainLong');
  const target = nextPlace(state, from, 1, steps, rng);
  if (!target) return { state, news: [] };
  const chain: SiteChain = { id: `chain-${workedId}`, name: randPick(rng, NAMES), step: 1, steps, systemId: target.id, foundAt: nowMs };
  return {
    state: place(withPaths(state, { chains: [...openChains(state), chain] }), chain),
    news: [{ title: `Site chain found: ${chain.name}`, body: `${steps} sites. The first is in ${target.name}.`, at: nowMs, tone: 'good', toast: true, systemId: target.id }],
  };
}

function advanceChain(state: GameState, chain: SiteChain, nowMs: number): { state: GameState; news: PathNews[] } {
  const from = systemOf(state.galaxy.seed, chain.systemId);
  const others = openChains(state).filter(entry => entry.id !== chain.id);
  const rng = rngFor(state.galaxy.seed, `${chain.id}-next-${chain.step}`);
  const target = from && chain.step < chain.steps ? nextPlace(state, from, chain.step + 1, chain.steps, rng) : null;
  if (target) {
    const next = { ...chain, step: chain.step + 1, systemId: target.id };
    return {
      state: place(withPaths(state, { chains: [...others, next] }), next),
      news: [{ title: `${chain.name}: site ${next.step} of ${chain.steps}`, body: `The next site is in ${target.name}.`, at: nowMs, tone: 'good', systemId: target.id }],
    };
  }
  const pay = chainPay(state, from?.security ?? 'highsec') * chain.steps;
  const paid = earnXp(payIsk(state, 'exploration', pay, { systemId: chain.systemId }), 'explorer', CHAIN_XP * chain.steps);
  return {
    state: earnInfluence(countPath(withPaths(paid, { chains: others }), 'chainsFinished'), chain.systemId, CHAIN_INFLUENCE),
    news: [{ title: `Site chain finished: ${chain.name}`, body: `The last site held ${Math.round(pay).toLocaleString()} mk.`, at: nowMs, tone: 'good', toast: true, systemId: chain.systemId }],
  };
}

/** <summary>Follows up on sites just worked: moves a chain to its next site, or finds the start of a new one.</summary>
 * <param name="worked">The sites worked, oldest first.</param>
 */
export function followChains(state: GameState, worked: ReadonlyArray<{ id: string; systemId: string }>, nowMs: number): { state: GameState; news: PathNews[] } {
  let s = state;
  const news: PathNews[] = [];
  for (const site of worked) {
    const chain = openChains(s).find(entry => chainSiteId(entry) === site.id);
    const result = chain ? advanceChain(s, chain, nowMs)
      : rankOpens(s, 'chains') && !site.id.startsWith('chain-') ? startChain(s, site.id, site.systemId, nowMs)
      : null;
    if (!result) continue;
    s = result.state;
    news.push(...result.news);
  }
  return { state: s, news };
}

/** <summary>Stops following a chain. Its site is gone.</summary> */
export function dropChain(state: GameState, chainId: string): GameState | null {
  const chain = openChains(state).find(entry => entry.id === chainId);
  if (!chain) return null;
  const there = (state.galaxy.anomalies[chain.systemId] ?? []).filter(anomaly => anomaly.id !== chainSiteId(chain));
  return withPaths({ ...state, galaxy: { ...state.galaxy, anomalies: { ...state.galaxy.anomalies, [chain.systemId]: there } } }, { chains: openChains(state).filter(entry => entry.id !== chainId) });
}
