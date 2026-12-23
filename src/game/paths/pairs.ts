import { payIsk } from '@/game/history/ledger';
import type { GameState } from '@/types/game.types';
import type { FocusId } from '@/game/focus/focus.config';
import type { Claim, PathNews } from '@/types/paths.types';
import { ORE_BELTS } from '@/game/systems/mining/mining.config';
import { getBeltsForSystem } from '@/game/systems/mining/mining.logic';
import { hasMarketStation } from '@/game/systems/market/stationGoods';
import { earnInfluence } from '@/game/paths/charter.rules';
import { systemOf } from '@/game/paths/places';
import { pathRank, pathsOf, withPaths } from '@/game/paths/ranks';
import { treeValue } from '@/game/tree/effects';

/** <summary>What two paths open together at rank 3 in both.</summary> */
export type PairId = 'escort' | 'back-door' | 'warships' | 'first-market' | 'claims' | 'supply-line';

/** <summary>The six pairs of paths and what each opens.</summary> */
export const PAIRS: ReadonlyArray<{ id: PairId; paths: readonly [FocusId, FocusId]; name: string; text: string }> = [
  { id: 'escort', paths: ['mercenary', 'trader'], name: 'Convoy escort', text: 'NPC convoys pay to fly along with routes that have a security wing' },
  { id: 'back-door', paths: ['mercenary', 'explorer'], name: 'Hidden ways in', text: 'Scanning a stronghold’s system skips its first stage' },
  { id: 'warships', paths: ['mercenary', 'industrialist'], name: 'War supplies', text: 'Factions order warships, and the one supplied takes over a border system' },
  { id: 'first-market', paths: ['explorer', 'trader'], name: 'First to market', text: 'No NPC traders for 48 h in a market you chart first' },
  { id: 'claims', paths: ['explorer', 'industrialist'], name: 'Claims', text: 'Turn a found ore pocket into a rich belt for 14 days' },
  { id: 'supply-line', paths: ['trader', 'industrialist'], name: 'Supply lines', text: 'One order buys inputs, builds and sells the goods' },
];

/** <summary>True when both paths of a pair are at rank 3.</summary> */
export function pairOpen(state: GameState, id: PairId): boolean {
  return PAIRS.find(pair => pair.id === id)!.paths.every(focus => pathRank(state, focus) >= 3);
}

/** <summary>What escorted convoys pay for each jump, for each point of the security wing's combat rating.</summary> */
export const ESCORT_PAY = 25;

/** <summary>The most escorted convoys pay for each jump.</summary> */
export const ESCORT_PAY_MAX = 5_000;

/** <summary>Hours a newly charted market is free of NPC traders.</summary> */
export const FIRST_MARKET_HOURS = 48;

/** <summary>Days a claimed belt stays rich.</summary> */
export const CLAIM_DAYS = 14;

/** <summary>The richness of a claimed belt; ordinary belts are around 1.</summary> */
export const CLAIM_RICHNESS = 2.5;

/** <summary>What a claim costs, in marks.</summary> */
export const CLAIM_COST = 400_000;

/** <summary>The most claims at once.</summary> */
export const MAX_CLAIMS = 3;

/** <summary>The terms of a claim made now, with the corporation's skills.</summary> */
export function claimTerms(state: GameState): { cost: number; days: number; richness: number; most: number } {
  return {
    cost: Math.round(CLAIM_COST * (1 - treeValue(state, 'claimCost'))),
    days: Math.round(CLAIM_DAYS * (1 + treeValue(state, 'claimDays'))),
    richness: CLAIM_RICHNESS * (1 + treeValue(state, 'claimRich')),
    most: MAX_CLAIMS + treeValue(state, 'claimMax'),
  };
}

const HOUR_MS = 3_600_000;

/** <summary>What NPC convoys pay a guarded route for one run over a number of jumps; zero until the pair is open or without a security wing.</summary> */
export function escortPay(state: GameState, wingRating: number, jumps: number): number {
  return wingRating > 0 && jumps > 0 && pairOpen(state, 'escort') ? Math.round(jumps * Math.min(ESCORT_PAY_MAX, wingRating * ESCORT_PAY) * Math.max(0, 1 + treeValue(state, 'escortPay') + treeValue(state, 'convoyPay'))) : 0;
}

/** <summary>True while a system's market has no traders but the corporation.</summary> */
export function isFirstMarket(state: GameState, systemId: string): boolean {
  return (state.paths?.firstMarkets?.[systemId] ?? 0) > state.lastUpdatedAt;
}

/** <summary>Closes newly charted markets to NPC traders for a while.</summary> */
export function openFirstMarkets(state: GameState, systemIds: readonly string[], nowMs: number): GameState {
  if (systemIds.length === 0 || !pairOpen(state, 'first-market')) return state;
  const fresh = systemIds.filter(id => hasMarketStation(state, id));
  if (fresh.length === 0) return state;
  const open = Object.entries(pathsOf(state).firstMarkets ?? {}).filter(([, until]) => until > nowMs);
  return withPaths(state, { firstMarkets: { ...Object.fromEntries(open), ...Object.fromEntries(fresh.map(id => [id, nowMs + FIRST_MARKET_HOURS * (1 + treeValue(state, 'firstTime')) * HOUR_MS])) } });
}

/** <summary>The claims that still hold.</summary> */
export function claimsOf(state: GameState): readonly Claim[] {
  return pathsOf(state).claims ?? [];
}

/** <summary>The belt a claim in a system would make rich: the one whose ore is worth the most, or null without a belt.</summary> */
export function claimBelt(state: GameState, systemId: string): string | null {
  const taken = new Set(claimsOf(state).filter(claim => claim.systemId === systemId).map(claim => claim.beltId));
  const worth = (beltId: string) => ORE_BELTS[beltId].outputs.reduce((sum, output) => sum + output.baseRate * (state.systems.market.prices[output.resourceId] ?? 0), 0);
  return getBeltsForSystem(systemId, state.galaxy.seed).filter(id => ORE_BELTS[id] && !taken.has(id)).sort((a, b) => worth(b) - worth(a))[0] ?? null;
}

/** <summary>The scanned ore pockets that could be claimed, by system and site.</summary> */
export function claimablePockets(state: GameState): Array<{ systemId: string; siteId: string; beltId: string }> {
  if (!pairOpen(state, 'claims')) return [];
  const found: Array<{ systemId: string; siteId: string; beltId: string }> = [];
  for (const [systemId, sites] of Object.entries(state.galaxy.anomalies)) {
    const site = sites.find(entry => entry.type === 'ore-pocket' && entry.revealed && !entry.depleted && (entry.expiresAt === null || entry.expiresAt > state.lastUpdatedAt));
    const beltId = site ? claimBelt(state, systemId) : null;
    if (site && beltId) found.push({ systemId, siteId: site.id, beltId });
  }
  return found;
}

/** <summary>Claims a scanned ore pocket: the system's best belt turns rich for two weeks.</summary> */
export function claimPocket(state: GameState, systemId: string): GameState | null {
  const pocket = claimablePockets(state).find(entry => entry.systemId === systemId);
  const terms = claimTerms(state);
  if (!pocket || claimsOf(state).filter(claim => !claim.free).length >= terms.most || (state.resources.credits ?? 0) < terms.cost) return null;
  const paid: GameState = {
    ...payIsk(state, 'fees', -terms.cost, { systemId }),
    galaxy: { ...state.galaxy, anomalies: { ...state.galaxy.anomalies, [systemId]: state.galaxy.anomalies[systemId].map(site => site.id === pocket.siteId ? { ...site, depleted: true } : site) } },
  };
  return earnInfluence(enrich(paid, { systemId, beltId: pocket.beltId, until: state.lastUpdatedAt + terms.days * 24 * HOUR_MS }, terms.richness), systemId, 2);
}

function enrich(state: GameState, claim: Claim, richness: number): GameState {
  const { beltRichnessOverride } = state.galaxy;
  const next = { ...state, galaxy: { ...state.galaxy, beltRichnessOverride: { ...beltRichnessOverride, [claim.systemId]: { ...beltRichnessOverride?.[claim.systemId], [claim.beltId]: richness } } } };
  return withPaths(next, { claims: [...claimsOf(state), claim] });
}

/** <summary>Makes the best belt of a system rich for free, as the Motherlode skill does with a worked ore pocket. Does nothing without a belt left there or with three such belts already.</summary> */
export function addFreeClaim(state: GameState, systemId: string): GameState {
  const beltId = claimBelt(state, systemId);
  if (!beltId || claimsOf(state).filter(claim => claim.free).length >= MAX_CLAIMS) return state;
  return enrich(state, { systemId, beltId, until: state.lastUpdatedAt + CLAIM_DAYS * 24 * HOUR_MS, free: true }, CLAIM_RICHNESS);
}

/** <summary>Ends claims whose time is up and gives their belts back their own richness.</summary> */
export function tickClaims(state: GameState, nowMs: number): { state: GameState; news: PathNews[] } {
  const over = claimsOf(state).filter(claim => claim.until <= nowMs);
  if (over.length === 0) return { state, news: [] };
  const beltRichnessOverride = { ...state.galaxy.beltRichnessOverride };
  for (const { systemId, beltId } of over) {
    const rest = Object.fromEntries(Object.entries(beltRichnessOverride[systemId] ?? {}).filter(([id]) => id !== beltId));
    if (Object.keys(rest).length > 0) beltRichnessOverride[systemId] = rest;
    else delete beltRichnessOverride[systemId];
  }
  return {
    state: withPaths({ ...state, galaxy: { ...state.galaxy, beltRichnessOverride } }, { claims: claimsOf(state).filter(claim => claim.until > nowMs) }),
    news: over.map(claim => ({ title: `Claim ended in ${systemOf(state.galaxy.seed, claim.systemId)?.name ?? claim.systemId}`, body: `${ORE_BELTS[claim.beltId]?.name ?? 'The belt'} is back to its usual richness.`, at: nowMs, tone: 'plain' as const, systemId: claim.systemId })),
  };
}
