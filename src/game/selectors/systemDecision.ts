import type { GameState } from '@/types/game.types';
import type { StarSystem, SystemSecurity } from '@/types/galaxy.types';
import { RESOURCE_REGISTRY } from '@/game/resources/resourceRegistry';
import { findRoute } from '@/game/galaxy/route.logic';
import { isCharted } from '@/game/galaxy/charted';
import { estimatePathSeconds } from '@/game/systems/fleet/fleet.orders';
import { getLocalPrice } from '@/game/systems/market/market.logic';
import { getAliveNpcGroupsInSystem } from '@/game/systems/combat/combat.logic';
import { selectFleetSummaries } from '@/game/selectors/fleets';
import { CHEAP_LEAN, PRICEY_LEAN, tradeGoodIds, travelProfile } from '@/game/selectors/trade';
import { usableDeposits, type LeadOrder, type LeadPayoffUnit } from '@/game/selectors/leads';
import { JOB_SORT_LABEL, jobCost, selectFleetJobs, type CompareRow, type FleetJobKind, type JobOption } from '@/game/selectors/fleetJobs';

/** <summary>Where a locked row's "How to get one" button leads: the Licences panel or the fleet panel.</summary> */
export type UnlockTarget = 'licences' | 'fleet';

/** <summary>One thing worth doing in a system: what, what it pays, why, which fleet would do it and how long it takes to get there. A locked row has no order and says why instead.</summary> */
export interface DecisionRow {
  id: string;
  kind: FleetJobKind;
  title: string;
  reason: string;
  payoff: { amount: number; unit: LeadPayoffUnit } | null;
  fleetId: string | null;
  fleetName: string | null;
  travelSeconds: number;
  hops: number;
  path: string[];
  legSecurity: SystemSecurity[];
  order: LeadOrder | null;
  /** <summary>What the fleet gives up to do this, such as the mining it stops.</summary> */
  cost: string | null;
  /** <summary>Why the row cannot be done yet; null when it can.</summary> */
  locked: string | null;
  unlock: UnlockTarget | null;
  /** <summary>The row measured against what its fleet does now; empty for locked rows.</summary> */
  compare: CompareRow[];
  /** <summary>What the row earns each hour at HQ prices, or null for one-off and locked jobs.</summary> */
  iskPerHour: number | null;
}

/** <summary>How a system's price for a good compares with HQ's: cheap enough to buy here, high enough to sell here, or about the same.</summary> */
export type MarketTag = 'buy' | 'sell' | 'same';

/** <summary>One good on a system's market, priced against HQ.</summary> */
export interface MarketRow {
  resourceId: string;
  name: string;
  price: number;
  hqPrice: number;
  tag: MarketTag;
  /** <summary>Units of the good held at HQ.</summary> */
  held: number;
}

/** <summary>Everything the system card needs to help pick what to do in a system.</summary> */
export interface SystemDecision {
  systemId: string;
  charted: boolean;
  isHq: boolean;
  /** <summary>The trip from HQ: path, jumps and flight time at the corporation's usual range. Null at HQ or when HQ cannot reach it.</summary> */
  fromHq: { path: string[]; hops: number; travelSeconds: number } | null;
  doHere: DecisionRow[];
  market: MarketRow[];
  belts: { count: number; free: number; bestRichness: number | null };
  danger: { groups: number; strongest: number; names: string[] };
}

/** <summary>The most rows the Do here list shows.</summary> */
export const DO_HERE_LIMIT = 4;

/** <summary>The most goods the Market here list shows.</summary> */
export const MARKET_ROW_LIMIT = 5;

const KIND_RANK: Record<FleetJobKind, number> = { mine: 0, trade: 1, patrol: 2, explore: 3, haul: 4, move: 5 };

function goodName(resourceId: string): string {
  return RESOURCE_REGISTRY[resourceId]?.name ?? resourceId;
}

function sortValue(option: JobOption): number {
  const label = JOB_SORT_LABEL[option.kind];
  const row = label ? option.compare?.find(candidate => candidate.label === label) : undefined;
  return typeof row?.next === 'number' ? row.next : 0;
}

function baselineValue(option: JobOption): number | null {
  const label = JOB_SORT_LABEL[option.kind];
  const row = label ? option.compare?.find(candidate => candidate.label === label) : undefined;
  return typeof row?.now === 'number' ? row.now : null;
}

function compareRows(a: DecisionRow, b: DecisionRow): number {
  if (a.iskPerHour !== null || b.iskPerHour !== null) return (b.iskPerHour ?? -1) - (a.iskPerHour ?? -1);
  return KIND_RANK[a.kind] - KIND_RANK[b.kind] || a.travelSeconds - b.travelSeconds;
}

/** <summary>What the Do here list is sorted by, shown above it.</summary> */
export const DO_HERE_SORT_LABEL = 'mk/h (after haul trips for mining)';

function fromOption(state: GameState, option: JobOption, fleetId: string, fleetName: string, systemName: string): DecisionRow {
  const suffix = ` in ${systemName}`;
  return {
    id: option.id,
    kind: option.kind,
    title: option.kind === 'mine' && option.title.endsWith(suffix) ? option.title.slice(0, -suffix.length) : option.title,
    reason: option.reason,
    payoff: option.payoff,
    fleetId,
    fleetName,
    travelSeconds: option.travelSeconds,
    hops: option.hops,
    path: option.path,
    legSecurity: option.legSecurity,
    order: option.order,
    cost: jobCost(state, fleetId, option.kind, option.systemId),
    locked: null,
    unlock: null,
    compare: option.compare ?? [],
    iskPerHour: option.netIskPerHour ?? option.iskPerHour ?? null,
  };
}

function lockedRow(id: string, kind: FleetJobKind, title: string, reason: string, locked: string, unlock: UnlockTarget | null): DecisionRow {
  return {
    id,
    kind,
    title,
    reason,
    payoff: null,
    fleetId: null,
    fleetName: null,
    travelSeconds: 0,
    hops: 0,
    path: [],
    legSecurity: [],
    order: null,
    cost: null,
    locked,
    unlock,
    compare: [],
    iskPerHour: null,
  };
}

/**
 * <summary>Prices every trade good in a system against HQ and tags the ones worth acting on. Goods held at HQ and goods far from HQ's price come first.</summary>
 * <returns>Up to MARKET_ROW_LIMIT rows, or none for an uncharted system or one with no HQ.</returns>
 */
export function systemMarketRows(state: GameState, systemId: string, limit = MARKET_ROW_LIMIT): MarketRow[] {
  const hqSystemId = state.systems.factions.homeStationSystemId;
  if (!hqSystemId || !isCharted(state.galaxy, systemId)) return [];
  const rows: MarketRow[] = [];
  for (const resourceId of tradeGoodIds(state.systems.market.prices)) {
    const price = getLocalPrice(state, resourceId, systemId);
    const hqPrice = getLocalPrice(state, resourceId, hqSystemId);
    if (price <= 0 || hqPrice <= 0) continue;
    const ratio = price / hqPrice;
    const tag: MarketTag = systemId === hqSystemId ? 'same' : ratio <= CHEAP_LEAN ? 'buy' : ratio >= PRICEY_LEAN ? 'sell' : 'same';
    rows.push({ resourceId, name: goodName(resourceId), price, hqPrice, tag, held: Math.floor(state.resources[resourceId] ?? 0) });
  }
  const weight = (row: MarketRow) => Math.abs(Math.log(row.price / row.hqPrice));
  return rows.sort((a, b) => weight(b) - weight(a)).slice(0, limit);
}

/**
 * <summary>Builds the system card's advice: the best things your fleets could do in the system, each with its payoff, fleet and trip, plus the jobs the system offers that are locked and why; its market against HQ; and its belts and dangers.</summary>
 * <param name="systems">Every system in the galaxy.</param>
 * <param name="systemId">The system to advise on.</param>
 * <returns>The decision, or null when the system does not exist.</returns>
 */
export function selectSystemDecision(state: GameState, systems: StarSystem[], systemId: string): SystemDecision | null {
  const system = systems.find(candidate => candidate.id === systemId);
  if (!system) return null;
  const hqSystemId = state.systems.factions.homeStationSystemId;
  const charted = isCharted(state.galaxy, systemId);
  const isHq = hqSystemId === systemId;

  let fromHq: SystemDecision['fromHq'] = null;
  if (hqSystemId && !isHq) {
    const profile = travelProfile(state, null);
    const route = findRoute(systems, hqSystemId, systemId, profile.jumpRangeLY);
    if (route && route.hops > 0) {
      fromHq = { path: route.path, hops: route.hops, travelSeconds: estimatePathSeconds(state, route.path, profile.warpMultiplier, systems) };
    }
  }

  const summaries = selectFleetSummaries(state).filter(summary => summary.shipCount > 0);
  const bestByKind = new Map<FleetJobKind, { row: DecisionRow; value: number; travel: number }>();
  const lockReasons = new Map<FleetJobKind, string>();
  let minersDoBetter = false;
  for (const summary of summaries) {
    for (const job of selectFleetJobs(state, systems, summary.id, systemId)) {
      if (job.kind === 'move' || job.kind === 'haul') continue;
      if (job.locked && job.options.length === 0 && !lockReasons.has(job.kind)) lockReasons.set(job.kind, job.locked);
      for (const option of job.options) {
        if (option.systemId !== systemId) continue;
        const now = baselineValue(option);
        if (job.kind === 'mine' && now !== null && now > 0 && sortValue(option) <= now) {
          minersDoBetter = true;
          continue;
        }
        const value = sortValue(option);
        const current = bestByKind.get(job.kind);
        if (!current || value > current.value || (value === current.value && option.travelSeconds < current.travel)) {
          bestByKind.set(job.kind, { row: fromOption(state, option, summary.id, summary.name, system.name), value, travel: option.travelSeconds });
        }
      }
    }
  }

  const rows = [...bestByKind.values()].map(entry => entry.row).sort(compareRows);

  const deposits = charted ? usableDeposits(state, system) : [];
  const beltCount = system.bodies.reduce((sum, body) => sum + body.beltIds.length, 0);
  const bestDeposit = [...deposits].sort((a, b) => b.richness - a.richness)[0];

  if (!bestByKind.has('mine') && !minersDoBetter && bestDeposit) {
    const anyMiner = summaries.some(summary => {
      const fleet = state.systems.fleet.fleets[summary.id];
      return fleet?.wings?.some(wing => wing.type === 'mining' && wing.shipIds.length > 0);
    });
    rows.push(lockedRow(
      `mine-locked|${systemId}`,
      'mine',
      `Mine ${bestDeposit.name}`,
      `Richness ×${bestDeposit.richness.toFixed(2)}${bestDeposit.oreNames.length > 0 ? ` · ${bestDeposit.oreNames.join(', ')}` : ''}`,
      anyMiner ? (lockReasons.get('mine') ?? 'Your miners are busy or out of reach.') : 'Needs a fleet with a mining ship.',
      anyMiner ? null : 'fleet',
    ));
  }

  const market = systemMarketRows(state, systemId);
  const sellable = market.find(row => row.tag === 'sell' && row.held > 0);
  if (!bestByKind.has('trade') && sellable && !isHq) {
    const reason = lockReasons.get('trade') ?? 'No free fleet can fly it right now.';
    const unlock: UnlockTarget | null = reason.includes('licence') ? 'licences' : null;
    rows.push(lockedRow(
      `trade-locked|${systemId}`,
      'trade',
      `Sell ${sellable.name} here`,
      `${sellable.price.toFixed(2)} here · HQ ${sellable.hqPrice.toFixed(2)} (+${Math.round((sellable.price / sellable.hqPrice - 1) * 100)}%) · held ${sellable.held.toLocaleString()}`,
      reason,
      unlock,
    ));
  }

  const groups = getAliveNpcGroupsInSystem(state, systemId);
  return {
    systemId,
    charted,
    isHq,
    fromHq,
    doHere: rows.slice(0, DO_HERE_LIMIT),
    market,
    belts: { count: beltCount, free: deposits.length, bestRichness: bestDeposit ? bestDeposit.richness : null },
    danger: { groups: groups.length, strongest: groups.reduce((max, group) => Math.max(max, group.strength), 0), names: groups.map(group => group.name) },
  };
}
