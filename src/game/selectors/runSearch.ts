import type { GameState } from '@/types/game.types';
import type { StarSystem } from '@/types/galaxy.types';
import { closedToTrade } from '@/game/paths/charter.rules';
import { systemDistance } from '@/game/galaxy/galaxy.gen';
import { systemById } from '@/game/galaxy/jumpGraph';
import { lyToUnits } from '@/game/galaxy/route.logic';
import { FLEET_WARP_SPEED, fleetMinLegSeconds, getWarpSpeedMultiplier } from '@/game/galaxy/travel.logic';
import { unitsThatFit } from '@/game/resources/cargoVolume';
import { routeFlows, settlingShare, tradeGoodIds, tradeOpportunities, travelProfile, type TradeOpportunity } from '@/game/selectors/trade';
import { fleetSecurityRating, pathPirateRisk } from '@/game/systems/combat/combat.logic';
import { computeFleetCargoCapacity } from '@/game/systems/fleet/fleet.logic';
import { cargoSkillsOf } from '@/game/systems/fleet/shipSkills';
import { availableStock, getMarketProfile, localLean } from '@/game/systems/market/market.logic';
import { STOCK_PRICE_ELASTICITY, stockPriceFactor } from '@/game/systems/market/marketStock';
import { allEffects, hasSkillsTaken } from '@/game/tree/effects';
import { costOfLoss, mostRunBonus, runBonuses } from '@/game/tree/traderRules';

/** <summary>How many known markets around a starting point a run search compares, nearest first.</summary> */
export const RUN_SEARCH_MARKETS = 60;

/** <summary>How far a run search looks from its starting point, in jumps of the fleet's range.</summary> */
export const RUN_SEARCH_JUMPS = 12;

const RUN_SEARCH_CHECKED = 8;
const PATH_DETOUR = 1.2;

interface KnownMarket {
  lean: number;
  share: number;
  stock: number;
  makes: number;
  uses: number;
}

interface RunEstimate {
  from: string;
  to: string;
  resourceId: string;
  earns: number;
}

let lastTrips: { key: string; perHour: Float64Array } | null = null;

function loadsPerHour(near: readonly StarSystem[], jump: number, speed: number, minLeg: number): Float64Array {
  const key = `${jump}|${speed}|${minLeg}|${near.map(system => `${system.id}:${system.x}`).join()}`;
  if (lastTrips?.key === key) return lastTrips.perHour;
  const perHour = new Float64Array(near.length * near.length);
  near.forEach((from, a) => near.forEach((to, b) => {
    const distance = systemDistance(from, to) * PATH_DETOUR;
    perHour[a * near.length + b] = 1800 / Math.max(minLeg * Math.ceil(distance / jump), distance / speed, 1);
  }));
  lastTrips = { key, perHour };
  return perHour;
}

interface MarketTable {
  at: number;
  market: GameState['systems']['market'];
  paths: GameState['paths'];
  bySystem: Map<string, KnownMarket[]>;
}

const marketTables = new WeakMap<GameState['galaxy'], MarketTable>();

function tableFor(state: GameState): Map<string, KnownMarket[]> {
  const table = marketTables.get(state.galaxy);
  if (table && table.at === state.lastUpdatedAt && table.market === state.systems.market && table.paths === state.paths) return table.bySystem;
  const bySystem = new Map<string, KnownMarket[]>();
  marketTables.set(state.galaxy, { at: state.lastUpdatedAt, market: state.systems.market, paths: state.paths, bySystem });
  return bySystem;
}

function marketsAt(state: GameState, systemId: string, goods: readonly string[]): KnownMarket[] {
  const bySystem = tableFor(state);
  let markets = bySystem.get(systemId);
  if (!markets) {
    markets = goods.map(resourceId => {
      const profile = getMarketProfile(state, resourceId, systemId);
      return {
        lean: localLean(state, systemId, resourceId),
        share: settlingShare(state, resourceId, systemId),
        stock: availableStock(state, resourceId, systemId),
        makes: Math.max(1e-9, profile.producesPerHour),
        uses: Math.max(1e-9, profile.usesPerHour),
      };
    });
    bySystem.set(systemId, markets);
  }
  return markets;
}

/** <summary>A run found by a search over known markets, with what pirates are expected to take already counted.</summary> */
export interface FoundRun {
  run: TradeOpportunity;
  /** <summary>The share of each load pirates are expected to take.</summary> */
  lossShare: number;
  /** <summary>Marks per hour once both markets settle, less expected pirate losses.</summary> */
  iskPerHour: number;
}

const RUN_MEMORY_MS = 60_000;
const RUN_MEMORY_LIMIT = 40;
const remembered = new WeakMap<GameState['corp'], Map<string, FoundRun[]>>();

function searchKey(state: GameState, nearSystemId: string, fleetId: string, bank: number, limit: number): string {
  const { fleets, tradeRoutes = [] } = state.systems.fleet;
  const routes = tradeRoutes.map(route => [route.fleetId, route.enabled, route.fromSystemId, route.toSystemId, route.resourceId, route.amountPerRun, route.nextRun?.fromSystemId, route.nextRun?.toSystemId, route.nextRun?.resourceId].join(','));
  return [
    state.galaxy.seed, nearSystemId, fleetId, fleets[fleetId]?.shipIds.join(','), limit,
    Math.floor(state.lastUpdatedAt / RUN_MEMORY_MS), Math.round(Math.log2(1 + bank) * 4), Object.keys(state.galaxy.visitedSystems ?? {}).length, ...routes, ...Object.values(allEffects(state)),
  ].join('|');
}

/**
 * <summary>The most profitable runs between any two known markets around a system, not just the runs that start there. Every pair is ranked by an estimate, and the best of them are then worked out in full. Regions closed to trade are left out. An answer is kept for up to a minute of game time while the routes, the fleet and the size of the bank stay the same.</summary>
 * <param name="state">The game state.</param>
 * <param name="nearSystemId">The system to search around.</param>
 * <param name="fleetId">The fleet that would fly the run.</param>
 * <param name="systems">Every system in the galaxy.</param>
 * <param name="bank">The most marks one load may cost.</param>
 * <param name="limit">How many runs to return.</param>
 * <returns>Runs that make money, best first.</returns>
 */
export function bestRunsNearby(state: GameState, nearSystemId: string, fleetId: string, systems: StarSystem[], bank: number, limit = 1): FoundRun[] {
  let memory = remembered.get(state.corp);
  if (!memory) remembered.set(state.corp, memory = new Map());
  const key = searchKey(state, nearSystemId, fleetId, bank, limit);
  const known = memory.get(key);
  if (known) return known;
  if (memory.size >= RUN_MEMORY_LIMIT) memory.clear();
  const found = searchRuns(state, nearSystemId, fleetId, systems, bank, limit);
  memory.set(key, found);
  return found;
}

function searchRuns(state: GameState, nearSystemId: string, fleetId: string, systems: StarSystem[], bank: number, limit: number): FoundRun[] {
  const fleet = state.systems.fleet.fleets[fleetId];
  const center = systemById(systems, nearSystemId);
  if (!fleet || !center) return [];
  const travel = travelProfile(state, fleetId);
  const jump = lyToUnits(travel.jumpRangeLY);
  const near = Object.keys(state.galaxy.visitedSystems ?? {})
    .filter(id => state.galaxy.visitedSystems[id] && !closedToTrade(state, id))
    .map(id => systemById(systems, id))
    .filter((system): system is StarSystem => !!system)
    .map(system => ({ system, distance: systemDistance(center, system) }))
    .filter(entry => entry.distance <= jump * RUN_SEARCH_JUMPS)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, RUN_SEARCH_MARKETS)
    .map(entry => entry.system);
  if (near.length < 2) return [];

  const { prices } = state.systems.market;
  const goods = tradeGoodIds(prices);
  const markets = near.map(system => marketsAt(state, system.id, goods));
  const flows = routeFlows(state, systems, fleetId);
  const capacity = computeFleetCargoCapacity(fleet, state.systems.fleet.ships, cargoSkillsOf(state));
  const speed = FLEET_WARP_SPEED * getWarpSpeedMultiplier(state) * travel.warpMultiplier;
  const size = near.length;
  const runsPerHour = loadsPerHour(near, jump, speed, fleetMinLegSeconds(state));

  const bonusOf = hasSkillsTaken(state) ? runBonuses(state, fleetId) : null;
  const most = bonusOf ? 1 + mostRunBonus(state) : 1;
  const estimates: RunEstimate[] = [];
  let bar = 0;
  goods.forEach((resourceId, index) => {
    const base = prices[resourceId];
    const fits = unitsThatFit(capacity, resourceId);
    const ends = near.map((system, at) => {
      const market = markets[at][index];
      const flow = flows.get(`${system.id}|${resourceId}`);
      const buyShare = Math.max(0.05, market.share - (flow?.taken ?? 0) / market.makes);
      const sellShare = market.share + (flow?.added ?? 0) / market.uses;
      const buy = base * market.lean * stockPriceFactor(buyShare);
      const sell = base * market.lean * stockPriceFactor(sellShare);
      return {
        buy,
        sell,
        buyClimb: STOCK_PRICE_ELASTICITY * buy / (buyShare * market.makes),
        sellDrop: STOCK_PRICE_ELASTICITY * sell / (sellShare * market.uses),
        most: market.stock < 1 ? 0 : Math.min(fits, Math.floor(bank / buy)),
      };
    });
    for (let a = 0; a < size; a++) {
      const from = ends[a];
      if (from.most < 1) continue;
      for (let b = 0; b < size; b++) {
        const to = ends[b];
        const margin = to.sell - from.buy;
        if (a === b || margin <= 0) continue;
        const climb = from.buyClimb + to.sellDrop;
        const flow = Math.min(margin / (2 * climb), from.most * runsPerHour[a * size + b]);
        const plain = flow * (margin - climb * flow);
        if (plain * most <= bar) continue;
        const earns = bonusOf ? plain * (1 + bonusOf({ resourceId, fromSystemId: near[a].id, toSystemId: near[b].id })) : plain;
        if (earns <= bar) continue;
        let place = estimates.length;
        while (place > 0 && estimates[place - 1].earns < earns) place--;
        estimates.splice(place, 0, { from: near[a].id, to: near[b].id, resourceId, earns });
        if (estimates.length > RUN_SEARCH_CHECKED) estimates.pop();
        if (estimates.length === RUN_SEARCH_CHECKED) bar = estimates[RUN_SEARCH_CHECKED - 1].earns;
      }
    }
  });

  const guard = fleetSecurityRating(state, fleetId);
  const funded: GameState = { ...state, resources: { ...state.resources, credits: bank } };
  return estimates
    .flatMap(({ from, to, resourceId }) => tradeOpportunities(funded, from, fleetId, systems, 1, { toSystemId: to, goodIds: new Set([resourceId]) }))
    .filter(run => run.amount > 0 && run.buyPrice > 0)
    .map(run => {
      const { lossShare } = pathPirateRisk(state, run.path, guard, state.lastUpdatedAt);
      return { run, lossShare, iskPerHour: run.iskPerHour - run.buyPrice * run.amount * costOfLoss(state, lossShare) * 3600 / run.roundTripSeconds };
    })
    .filter(found => found.iskPerHour > 0)
    .sort((a, b) => b.iskPerHour - a.iskPerHour)
    .slice(0, limit);
}
