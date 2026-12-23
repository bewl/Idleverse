import { holds } from '@/game/licences/licences.logic';
import { payIsk } from '@/game/history/ledger';
import { contractSource } from '@/game/paths/contract.rules';
import { cachedPath, travelProfile } from '@/game/selectors/trade';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { getMarketProfile } from '@/game/systems/market/market.logic';
import { sellableUnits } from '@/game/paths/bound';
import type { GameState, TradeRoute } from '@/types/game.types';
import type { Contract, ContractKind, PathCounter, PathNews } from '@/types/paths.types';
import type { StarSystem } from '@/types/galaxy.types';
import type { FactionId } from '@/types/faction.types';
import { isCharted } from '@/game/galaxy/charted';
import { RESOURCE_REGISTRY, formatCredits } from '@/game/resources/resourceRegistry';
import { unitsThatFit } from '@/game/resources/cargoVolume';
import { FACTION_DEFINITIONS } from '@/game/systems/factions/faction.config';
import { moveStash, postStash } from '@/game/systems/factions/posts';
import { PATROL_ENGAGE_RATIO } from '@/game/systems/combat/combat.config';
import { computeFleetCombatRating, generateNpcGroupsForSystem } from '@/game/systems/combat/combat.logic';
import { estimatePathSeconds, issueFleetGroupOrder } from '@/game/systems/fleet/fleet.orders';
import { computeFleetCargoCapacity } from '@/game/systems/fleet/fleet.logic';
import { cargoSkillsOf } from '@/game/systems/fleet/shipSkills';
import { MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';
import { contactFromContract } from '@/game/systems/corporations/npcCorpLife';
import { NPC_SPECIALITY_GOODS, npcCorpAt, npcCorpById, npcCorpLabel, type NpcCorp } from '@/game/systems/corporations/npcCorps';
import { availableStock, getLocalPrice } from '@/game/systems/market/market.logic';
import { marketSize, marketTier } from '@/game/systems/market/marketStock';
import { randFloat, randPick, rngFor } from '@/game/utils/prng';
import { treeValue } from '@/game/tree/effects';
import { contractById, handOver, openContracts, unitsLeft, withContract } from '@/game/paths/contract.rules';
import { charterInForce, earnInfluence, hasStep, isQuiet } from '@/game/paths/charter.rules';
import { baseSystemId, hopsFrom, systemOf, systemsWithin } from '@/game/paths/places';
import { countPath, pathRank, pathsOf, rankOpens, withPaths } from '@/game/paths/ranks';
import { guardTerms } from '@/game/tree/mercenaryRules';

/** <summary>How long an offer stays on the board, in hours.</summary> */
export const OFFER_HOURS = 6;

/** <summary>Offers of each kind on the board at once, near HQ.</summary> */
export const OFFERS_PER_KIND = 3;

/** <summary>The most contracts a corporation can have open at once without skills.</summary> */
export const MAX_CONTRACTS = 6;

/** <summary>The most contracts a corporation can have open at once.</summary> */
export function maxContracts(state: GameState): number {
  return Math.max(1, MAX_CONTRACTS + treeValue(state, 'orderMax') + treeValue(state, 'contractMax'));
}

/** <summary>How far from HQ offers come from, in jumps.</summary> */
export const OFFER_REACH_JUMPS = 8;

/** <summary>Influence a finished contract earns in its region.</summary> */
export const CONTRACT_INFLUENCE = 2;

/** <summary>Hours of guard duty a protection contract runs, shortest and longest.</summary> */
export const GUARD_HOURS: readonly [number, number] = [4, 8];

/** <summary>What an hour of guarding pays, as a share of the bounty on the strongest group there.</summary> */
export const GUARD_PAY_SHARE = 1.5;

/** <summary>What finishing a protection contract adds, in hours of its pay.</summary> */
export const GUARD_BONUS_HOURS = 3;

/** <summary>What each delivery contract pays per unit, as a share of the base price. Markets never pay above 1.4.</summary> */
export const CONTRACT_PRICE: Readonly<Record<'supply' | 'bulk' | 'tech' | 'warship', readonly [number, number]>> = {
  supply: [1.5, 1.8],
  bulk: [1.5, 1.8],
  tech: [1.35, 1.6],
  warship: [1.6, 1.9],
};

const HOUR_MS = 3_600_000;
const SLOW_SOURCE = 10;
const SUPPLY_WORTH: readonly [number, number] = [80_000, 260_000];
const SUPPLY_HOLD_M3 = 24_000;
const DUE_HOURS: Readonly<Record<ContractKind, number>> = { protect: 0, supply: 24, bulk: 36, tech: 72, warship: 72 };
const FACTORY_HOURS: Readonly<Record<'bulk' | 'tech', readonly [number, number]>> = { bulk: [1, 3], tech: [0.5, 1.5] };
const BULK_RECIPES = ['craft-hull-plate', 'craft-thruster-node', 'craft-condenser-coil', 'craft-sensor-cluster', 'craft-shield-emitter', 'craft-armor-honeycomb', 'craft-targeting-bus'] as const;
/** <summary>The recipes Advanced orders can ask for.</summary> */
export const TECH_ORDER_RECIPES = ['craft-advanced-hull-plate', 'craft-advanced-thruster-node', 'craft-advanced-condenser-coil', 'recipe-ship-assault-frigate', 'recipe-ship-covert-ops'] as const;
const WAR_SHIPS: ReadonlyArray<readonly [string, number, number]> = [['ship-frigate', 6, 12], ['ship-destroyer', 3, 7], ['ship-cruiser', 1, 3]];
const NEVER_SUPPLIED = new Set(['crokitite', 'voidsteel']);

/** <summary>What finishing each kind of contract counts toward.</summary> */
export const CONTRACT_COUNTER: Readonly<Partial<Record<ContractKind, PathCounter>>> = {
  protect: 'protectionDone', supply: 'supplyFilled', bulk: 'bulkDelivered', tech: 'techDelivered',
};

/** <summary>What each kind of contract is called.</summary> */
export const CONTRACT_NAME: Readonly<Record<ContractKind, string>> = {
  protect: 'Protection', supply: 'Supply', bulk: 'Bulk order', tech: 'Advanced order', warship: 'Warship order',
};

/** <summary>True once the corporation is offered a kind of contract.</summary> */
export function contractsOpen(state: GameState, kind: ContractKind): boolean {
  if (kind === 'warship') return pathRank(state, 'mercenary') >= 3 && pathRank(state, 'industrialist') >= 3;
  if (kind === 'supply' && treeValue(state, 'supplySooner') > 0 && pathRank(state, 'trader') >= 2) return true;
  return rankOpens(state, kind === 'protect' ? 'protection' : kind);
}

/** <summary>Who pays for a contract, as the player knows them.</summary> */
export function contractPayer(state: GameState, contract: Contract): string {
  if (contract.factionId) return FACTION_DEFINITIONS[contract.factionId as FactionId]?.name ?? 'A faction';
  return contract.corpId ? npcCorpLabel(state, contract.corpId) : 'Unknown';
}

/** <summary>Everything a contract pays when it is filled.</summary> */
export function contractWorth(contract: Contract): number {
  return Math.round((contract.units ?? 0) * (contract.unitPrice ?? 0) + (contract.guardHours ?? 0) * (contract.payPerHour ?? 0) + (contract.bonus ?? 0));
}

/** <summary>What skills add to an order's pay when it is filled in the first half of its time; an offer counts as filled in time.</summary> */
export function earlyBonus(state: GameState, contract: Contract, nowMs = state.lastUpdatedAt): number {
  if (contract.kind === 'protect') return 0;
  return nowMs - (contract.takenAt ?? nowMs) < contract.dueHours * HOUR_MS / 2 ? Math.round((contract.units ?? 0) * (contract.unitPrice ?? 0) * treeValue(state, contract.kind === 'supply' ? 'supplyFast' : 'orderEarly')) : 0;
}

/** <summary>What one good is called.</summary> */
export function goodLabel(resourceId: string | undefined): string {
  return resourceId ? RESOURCE_REGISTRY[resourceId]?.name ?? resourceId : '';
}

interface OfferArea {
  anchorId: string;
  key: string;
  places: StarSystem[];
  slots: number;
}

function offerAreas(state: GameState): OfferArea[] {
  const { seed } = state.galaxy;
  const homeId = baseSystemId(state);
  const areas: OfferArea[] = [{ anchorId: homeId, key: 'home', places: systemsWithin(seed, homeId, OFFER_REACH_JUMPS), slots: OFFERS_PER_KIND }];
  for (const charter of pathsOf(state).charters ?? []) {
    if (!charterInForce(state, charter.regionIndex)) continue;
    areas.push({ anchorId: charter.systemId, key: `region-${charter.regionIndex}`, places: systemsWithin(seed, charter.systemId, OFFER_REACH_JUMPS).filter(system => system.regionIndex === charter.regionIndex), slots: 2 });
  }
  return areas.map(area => ({ ...area, places: area.places.filter(system => isCharted(state.galaxy, system.id)) }));
}

function strongestThere(state: GameState, systemId: string): { strength: number; bounty: number } {
  return generateNpcGroupsForSystem(state.galaxy.seed, systemId, state).reduce((best, group) => group.strength > best.strength ? group : best, { strength: 0, bounty: 0 });
}

function protectOffer(state: GameState, area: OfferArea, id: string, slot: number, rng: () => number): Contract | null {
  const places = area.places
    .filter(system => system.security !== 'highsec' && !isQuiet(state, system, 'ambushes'))
    .map(system => ({ system, ...strongestThere(state, system.id) }))
    .sort((a, b) => a.strength - b.strength);
  if (places.length === 0) return null;
  const terms = guardTerms(state);
  const share = (slot + rng()) / (area.slots + terms.offers);
  const place = places[Math.min(places.length - 1, Math.floor(share * places.length))];
  const usualHours = Math.round(randFloat(rng, ...GUARD_HOURS));
  const guardHours = Math.max(1, Math.round(usualHours * terms.hours));
  const usualPay = Math.round(place.bounty * GUARD_PAY_SHARE * terms.pay / 100) * 100;
  const payPerHour = Math.round(usualPay * usualHours / guardHours);
  return {
    id, kind: 'protect', corpId: npcCorpAt(state.galaxy.seed, place.system, rng()).id, systemId: place.system.id,
    dueHours: guardHours * 2 + 4, guardHours, payPerHour, bonus: Math.round(usualPay * (GUARD_BONUS_HOURS + terms.bonusHours)),
    minRating: Math.ceil(place.strength * PATROL_ENGAGE_RATIO * terms.rating),
  };
}

function goodsOf(corp: NpcCorp, prices: Record<string, number>): string[] {
  return NPC_SPECIALITY_GOODS[corp.speciality].filter(id => (prices[id] ?? 0) > 0 && !NEVER_SUPPLIED.has(id));
}

function supplyOffer(state: GameState, area: OfferArea, id: string, rng: () => number): Contract | null {
  const places = area.places.filter(system => system.id !== area.anchorId && marketTier(marketSize(state.galaxy.seed, system.id)) !== 'outpost');
  if (places.length === 0) return null;
  const system = randPick(rng, places);
  const corp = npcCorpAt(state.galaxy.seed, system, rng());
  const prices = state.systems.market.prices;
  const goods = goodsOf(corp, prices);
  if (goods.length === 0) return null;
  const resourceId = randPick(rng, goods);
  const size = Math.max(0.1, 1 + treeValue(state, 'supplySize'));
  const worth = randFloat(rng, ...SUPPLY_WORTH) * (1 + 0.5 * Math.max(0, pathRank(state, 'trader') - 3)) * size;
  const units = roundUnits(Math.min(worth / prices[resourceId], unitsThatFit(SUPPLY_HOLD_M3 * size, resourceId)));
  const dueHours = Math.max(1, Math.round(DUE_HOURS.supply * (1 + treeValue(state, 'supplyTime'))));
  return { id, kind: 'supply', corpId: corp.id, systemId: system.id, dueHours, resourceId, units, unitPrice: priceFor('supply', prices[resourceId] * Math.max(0.1, 1 + treeValue(state, 'supplyPay')), rng) };
}

function roundUnits(units: number): number {
  const step = units >= 1000 ? 100 : units >= 100 ? 10 : 1;
  return Math.max(1, Math.round(units / step) * step);
}

function dueHours(state: GameState, kind: 'bulk' | 'tech' | 'warship'): number {
  return Math.round(DUE_HOURS[kind] * (1 + treeValue(state, 'orderTime')));
}

function priceFor(kind: keyof typeof CONTRACT_PRICE, base: number, rng: () => number): number {
  const price = base * randFloat(rng, ...CONTRACT_PRICE[kind]);
  return price >= 100 ? Math.round(price) : Math.round(price * 100) / 100;
}

function orderOffer(state: GameState, area: OfferArea, kind: 'bulk' | 'tech', id: string, rng: () => number): Contract | null {
  const recipe = MANUFACTURING_RECIPES[randPick(rng, kind === 'bulk' ? BULK_RECIPES : TECH_ORDER_RECIPES)];
  const resourceId = recipe && Object.keys(recipe.outputs)[0];
  const anchor = systemOf(state.galaxy.seed, area.anchorId);
  if (!recipe || !resourceId || !anchor) return null;
  const twice = kind === 'bulk' && hasStep(state, anchor, 'forge', 3) ? 2 : 1;
  const hours = randFloat(rng, ...FACTORY_HOURS[kind]);
  return {
    id, kind, corpId: npcCorpAt(state.galaxy.seed, anchor, rng()).id, systemId: area.anchorId, dueHours: dueHours(state, kind), resourceId,
    units: roundUnits(hours * 3600 / recipe.timeCost * (kind === 'bulk' ? 1 + treeValue(state, 'orderSize') : 1)) * recipe.outputs[resourceId] * twice,
    unitPrice: priceFor(kind, (state.systems.market.prices[resourceId] ?? 0) * (1 + treeValue(state, kind === 'bulk' ? 'bulkPrice' : 'techPrice')), rng),
  };
}

function warshipOffer(state: GameState, area: OfferArea, id: string, rng: () => number): Contract | null {
  const factions = [...new Set(area.places.map(system => system.factionId).filter((faction): faction is FactionId => faction !== null))];
  if (factions.length === 0) return null;
  const [resourceId, low, high] = randPick(rng, WAR_SHIPS);
  return {
    id, kind: 'warship', corpId: null, factionId: randPick(rng, factions), systemId: area.anchorId, dueHours: dueHours(state, 'warship'), resourceId,
    units: Math.round(randFloat(rng, low, high)), unitPrice: priceFor('warship', (state.systems.market.prices[resourceId] ?? 0) * (1 + treeValue(state, 'warPrice')), rng),
  };
}

const boards = new WeakMap<object, { key: string; offers: readonly Contract[] }>();
const ORDER_KEYS = ['bulkPrice', 'techPrice', 'warPrice', 'orderSize', 'orderTime', 'orderChoice'] as const;
const SUPPLY_KEYS = ['supplyPay', 'supplySize', 'supplyTime', 'supplyOffers'] as const;

function moreOffers(state: GameState, area: OfferArea, kind: ContractKind): number {
  if (kind === 'protect') return guardTerms(state).offers;
  if (area.key !== 'home' || kind === 'warship') return 0;
  return kind === 'supply' ? Math.max(1 - area.slots, treeValue(state, 'supplyOffers')) : treeValue(state, 'orderChoice');
}

const KINDS: readonly ContractKind[] = ['protect', 'supply', 'bulk', 'tech', 'warship'];

/** <summary>When the offers on the board now are replaced.</summary> */
export function offersChangeAt(nowMs: number): number {
  return (Math.floor(nowMs / (OFFER_HOURS * HOUR_MS)) + 1) * OFFER_HOURS * HOUR_MS;
}

/** <summary>The contracts on offer now, only of kinds the corporation's ranks have opened. They follow the galaxy seed and the clock, and change every six hours.</summary> */
export function contractOffers(state: GameState): readonly Contract[] {
  const kinds = KINDS.filter(kind => contractsOpen(state, kind));
  if (kinds.length === 0) return [];
  const slot = Math.floor(state.lastUpdatedAt / (OFFER_HOURS * HOUR_MS));
  const charted = state.galaxy.visitedSystems;
  const plans = (pathsOf(state).charters ?? []).map(charter => `${charter.regionIndex}:${charterInForce(state, charter.regionIndex) ? JSON.stringify(charter.plan) : '-'}`).join(',');
  const key = [slot, kinds.join(), baseSystemId(state), pathRank(state, 'trader'), plans, guardTerms(state).key, ...[...ORDER_KEYS, ...SUPPLY_KEYS].map(skill => treeValue(state, skill))].join('|');
  let board = boards.get(charted);
  if (!board || board.key !== key) {
    const { seed } = state.galaxy;
    const offers: Contract[] = [];
    for (const area of offerAreas(state)) {
      for (const kind of kinds) {
        const slots = area.slots + moreOffers(state, area, kind);
        for (let i = 0; i < slots; i++) {
          const id = `job-${kind}-${area.key}-${slot}-${i}`;
          const rng = rngFor(seed, id);
          const offer = kind === 'protect' ? protectOffer(state, area, id, i, rng)
            : kind === 'supply' ? supplyOffer(state, area, id, rng)
            : kind === 'warship' ? (i === 0 ? warshipOffer(state, area, id, rng) : null)
            : orderOffer(state, area, kind, id, rng);
          if (offer) offers.push(offer);
        }
      }
    }
    boards.set(charted, board = { key, offers });
  }
  const taken = pathsOf(state).takenOffers;
  return taken ? board.offers.filter(offer => !taken[offer.id]) : board.offers;
}

/** <summary>True when a fleet is tied to a contract, as its guard or on its delivery route.</summary> */
export function fleetOnContract(state: GameState, fleetId: string): boolean {
  return openContracts(state).some(contract => contract.fleetId === fleetId)
    || (state.systems.fleet.tradeRoutes ?? []).some(route => route.fleetId === fleetId && !!route.contractId);
}

/** <summary>What keeps a fleet from taking on a contract, in plain words, or null when it can.</summary> */
export function contractFleetBlocker(state: GameState, contract: Contract, fleetId: string): string | null {
  const fleet = state.systems.fleet.fleets[fleetId];
  if (!fleet || fleet.shipIds.length === 0) return 'No ships';
  if (fleet.awayUntil) return 'On an expedition';
  if (fleetOnContract(state, fleetId)) return 'On another contract';
  if ((state.systems.fleet.tradeRoutes ?? []).some(route => route.fleetId === fleetId)) return 'Flying a trade route';
  if (fleet.freight) return 'Carrying freight';
  if (contract.kind === 'protect') {
    if (!holds(state, 'patrol')) return 'Needs the Patrols licence';
    const rating = Math.round(computeFleetCombatRating(state, fleetId));
    return rating < (contract.minRating ?? 0) ? `Rating ${rating} of ${contract.minRating}` : null;
  }
  if (contract.kind === 'supply' && unitsThatFit(computeFleetCargoCapacity(fleet, state.systems.fleet.ships, cargoSkillsOf(state)), contract.resourceId ?? '') <= 0) return 'No hold space';
  return null;
}

/** <summary>Where a supply contract's goods come from: HQ stock when it covers the order, otherwise the charted market near the buyer with the lowest price that has the goods. Markets that can't supply the whole order in half its time come last.</summary> */
export function supplySource(state: GameState, contract: Contract): { systemId: string; price: number; fromStock: boolean } | null {
  const good = contract.resourceId;
  if (!good) return null;
  const homeId = baseSystemId(state);
  if (homeId !== contract.systemId && sellableUnits(state, good) >= unitsLeft(contract)) return { systemId: homeId, price: getLocalPrice(state, good, homeId), fromStock: true };
  const wanted = Math.min(unitsLeft(contract), unitsThatFit(SUPPLY_HOLD_M3 / 4, good));
  let best: { systemId: string; price: number; fromStock: boolean } | null = null;
  let bestScore = Infinity;
  for (const system of systemsWithin(state.galaxy.seed, contract.systemId, OFFER_REACH_JUMPS)) {
    if (system.id === contract.systemId || !isCharted(state.galaxy, system.id)) continue;
    const price = getLocalPrice(state, good, system.id);
    const hops = hopsFrom(state.galaxy.seed, contract.systemId).get(system.id) ?? 0;
    const stock = availableStock(state, good, system.id);
    if (price <= 0 || stock < wanted) continue;
    const inTime = stock + getMarketProfile(state, good, system.id).producesPerHour * contract.dueHours / 2 >= unitsLeft(contract);
    const score = price * (1 + 0.03 * hops) * (inTime ? 1 : SLOW_SOURCE);
    if (score >= bestScore) continue;
    best = { systemId: system.id, price, fromStock: false };
    bestScore = score;
  }
  return best;
}

/** <summary>What a delivery fleet needs to fill a supply contract from a source.</summary> */
export interface SupplyRuns {
  /** <summary>Units that fit in the hold.</summary> */
  perRun: number;
  runs: number;
  /** <summary>Hours from sending the fleet to the last delivery.</summary> */
  hours: number;
}

/** <summary>How many runs a fleet needs for a supply contract and how long they take; null when nothing fits its hold or there is no way there.</summary> */
export function supplyRuns(state: GameState, contract: Contract, sourceId: string, fleetId: string): SupplyRuns | null {
  const fleet = state.systems.fleet.fleets[fleetId];
  if (!fleet || !contract.resourceId) return null;
  const perRun = unitsThatFit(computeFleetCargoCapacity(fleet, state.systems.fleet.ships, cargoSkillsOf(state)), contract.resourceId);
  const { jumpRangeLY, warpMultiplier } = travelProfile(state, fleetId);
  const systems = generateGalaxy(state.galaxy.seed);
  const secondsTo = (from: string, to: string) => {
    if (from === to) return 0;
    const path = cachedPath(state.galaxy.seed, systems, from, to, jumpRangeLY);
    return path ? estimatePathSeconds(state, path, warpMultiplier, systems) : null;
  };
  const there = secondsTo(fleet.currentSystemId, sourceId);
  const oneWay = secondsTo(sourceId, contract.systemId);
  if (perRun <= 0 || there === null || oneWay === null) return null;
  const runs = Math.ceil(unitsLeft(contract) / perRun);
  return { perRun, runs, hours: (there + oneWay * (runs * 2 - 1)) / 3600 };
}

function withFleet(state: GameState, fleetId: string, change: Partial<GameState['systems']['fleet']['fleets'][string]>): GameState {
  const { fleet } = state.systems;
  return { ...state, systems: { ...state.systems, fleet: { ...fleet, fleets: { ...fleet.fleets, [fleetId]: { ...fleet.fleets[fleetId], ...change } } } } };
}

/** <summary>Puts a fleet on a taken contract: a guard flies to the system and stays there, a delivery fleet starts a route from the cheapest source.</summary>
 * <returns>The new state, or null when the fleet can't do it.</returns>
 */
export function sendOnContract(state: GameState, contractId: string, fleetId: string): GameState | null {
  const contract = contractById(state, contractId);
  if (!contract || contractFleetBlocker(state, contract, fleetId)) return null;
  const fleet = state.systems.fleet.fleets[fleetId];
  if (contract.kind === 'protect') {
    const moved = fleet.currentSystemId === contract.systemId && !fleet.fleetOrder ? state : issueFleetGroupOrder(state, fleetId, contract.systemId);
    if (!moved) return null;
    return withContract(withFleet(moved, fleetId, { combatOrder: { type: 'patrol', lastCombatAt: 0 }, isScanning: false, surveyAnchorId: undefined, joinFleetId: undefined }), contractId, { fleetId });
  }
  if (contract.kind !== 'supply' || !contract.resourceId) return null;
  const source = supplySource(state, contract);
  if (!source) return null;
  const route: TradeRoute = {
    id: `route-${contract.id}-${fleetId}`,
    name: `${goodLabel(contract.resourceId)} for ${systemOf(state.galaxy.seed, contract.systemId)?.name ?? 'a contract'}`,
    fleetId,
    fromSystemId: source.systemId,
    toSystemId: contract.systemId,
    resourceId: contract.resourceId,
    amountPerRun: unitsLeft(contract),
    enabled: true,
    inTransit: 0,
    buyCostForTransit: 0,
    lastRunProfit: null,
    totalRunsCompleted: 0,
    mode: source.fromStock ? 'export' : 'trade',
    contractId: contract.id,
  };
  const free = withFleet(state, fleetId, { combatOrder: null, isScanning: false, surveyAnchorId: undefined, joinFleetId: undefined });
  return { ...free, systems: { ...free.systems, fleet: { ...free.systems.fleet, tradeRoutes: [...(state.systems.fleet.tradeRoutes ?? []), route] } } };
}

/** <summary>Takes an offer off the board. Guarding and supplying need a fleet; the other orders are filled from stock.</summary>
 * <returns>The new state, or null when the offer is gone, there is no room, or the fleet can't do it.</returns>
 */
export function acceptContract(state: GameState, offerId: string, fleetId: string | null): GameState | null {
  const offer = contractOffers(state).find(entry => entry.id === offerId);
  if (!offer || openContracts(state).length >= maxContracts(state)) return null;
  const nowMs = state.lastUpdatedAt;
  const contract: Contract = { ...offer, takenAt: nowMs, dueAt: nowMs + offer.dueHours * HOUR_MS, delivered: 0, guarded: 0, paid: 0 };
  const kept = Object.fromEntries(Object.entries(pathsOf(state).takenOffers ?? {}).filter(([, until]) => until > nowMs));
  const taken = withPaths(state, { contracts: [...openContracts(state), contract], takenOffers: { ...kept, [offer.id]: offersChangeAt(nowMs) } });
  if (offer.kind !== 'protect' && offer.kind !== 'supply') return taken;
  return fleetId ? sendOnContract(taken, contract.id, fleetId) : null;
}

function handOverPlace(state: GameState, contract: Contract): 'hq' | 'post' {
  return contract.systemId !== baseSystemId(state) && !!state.systems.factions.outposts?.[contract.systemId] ? 'post' : 'hq';
}

/** <summary>Units of a contract's good ready to hand over: at HQ, or in the Outpost's storage for an order placed there.</summary> */
export function unitsReady(state: GameState, contract: Contract): number {
  if (!contract.resourceId || contract.kind === 'supply') return 0;
  const inPost = handOverPlace(state, contract) === 'post' ? postStash(state.systems.factions.outposts?.[contract.systemId], contract.resourceId).units : 0;
  return Math.floor(inPost + sellableUnits(state, contract.resourceId));
}

/** <summary>Hands over what is in stock for an order, as much as it still needs. Outpost storage is used first.</summary>
 * <returns>The new state, or null when there is nothing to hand over.</returns>
 */
export function deliverContract(state: GameState, contractId: string): GameState | null {
  const contract = contractById(state, contractId);
  if (!contract?.resourceId || contract.kind === 'supply' || contract.kind === 'protect') return null;
  const good = contract.resourceId;
  const units = Math.min(unitsLeft(contract), unitsReady(state, contract));
  if (units <= 0) return null;
  const inPost = handOverPlace(state, contract) === 'post' ? Math.min(units, Math.floor(postStash(state.systems.factions.outposts?.[contract.systemId], good).units)) : 0;
  let next = inPost > 0 ? moveStash(state, contract.systemId, good, -inPost).state : state;
  next = { ...next, resources: { ...next.resources, [good]: Math.max(0, (next.resources[good] ?? 0) - (units - inPost)) } };
  return handOver(next, contract, units).state;
}

/** <summary>Gives up a taken contract. What it already paid is kept.</summary> */
export function dropContract(state: GameState, contractId: string): GameState | null {
  const contract = contractById(state, contractId);
  return contract ? release(state, contract) : null;
}

function release(state: GameState, contract: Contract): GameState {
  const closed = withPaths(state, { contracts: openContracts(state).filter(entry => entry.id !== contract.id) });
  const fleet = contract.fleetId ? closed.systems.fleet.fleets[contract.fleetId] : undefined;
  if (!fleet || fleet.combatOrder?.type !== 'patrol' || fleet.combatOrder.anchorSystemId) return closed;
  return withFleet(closed, fleet.id, { combatOrder: { ...fleet.combatOrder, anchorSystemId: contract.systemId } });
}

function standsGuard(state: GameState, contract: Contract): boolean {
  const fleet = contract.fleetId ? state.systems.fleet.fleets[contract.fleetId] : undefined;
  return !!fleet && !fleet.fleetOrder && fleet.currentSystemId === contract.systemId && !!fleet.combatOrder;
}

function isFilled(contract: Contract): boolean {
  return contract.kind === 'protect' ? (contract.guarded ?? 0) >= (contract.guardHours ?? 0) - 1e-6 : unitsLeft(contract) <= 0;
}

function takeGround(state: GameState, contract: Contract): { state: GameState; system: StarSystem | null } {
  const ground = pathsOf(state).ground ?? {};
  const own = new Set([contract.factionId]);
  const target = systemsWithin(state.galaxy.seed, contract.systemId, OFFER_REACH_JUMPS * 2)
    .find(system => !own.has(ground[system.id] ?? system.factionId ?? undefined) && system.id !== contract.systemId
      && systemsWithin(state.galaxy.seed, system.id, 1).some(other => own.has(ground[other.id] ?? other.factionId ?? undefined)));
  if (!target || !contract.factionId) return { state, system: null };
  return { state: withPaths(state, { ground: { ...ground, [target.id]: contract.factionId } }), system: target };
}

/** <summary>How a contract reads in one line, such as "400 Hull Plate for Vale".</summary> */
export function contractTitle(state: GameState, contract: Contract): string {
  const place = systemOf(state.galaxy.seed, contract.systemId)?.name ?? contract.systemId;
  if (contract.kind === 'protect') return `Guard ${place}`;
  return contract.kind === 'supply'
    ? `${(contract.units ?? 0).toLocaleString()} ${goodLabel(contract.resourceId)} to ${place}`
    : `${(contract.units ?? 0).toLocaleString()} ${goodLabel(contract.resourceId)}`;
}

/** <summary>Moves taken contracts on: guard duty is paid by the hour, orders in full stock are handed over, filled ones are closed and counted, and late ones end.</summary> */
export function tickContracts(state: GameState, nowMs: number): { state: GameState; news: PathNews[] } {
  if (openContracts(state).length === 0) return { state, news: [] };
  const news: PathNews[] = [];
  const hours = Math.max(0, nowMs - state.lastUpdatedAt) / HOUR_MS;
  let s = state;
  for (const { id } of openContracts(state)) {
    let contract = contractById(s, id)!;
    if (contract.kind === 'protect' && hours > 0 && standsGuard(s, contract)) {
      const served = Math.min(hours, (contract.guardHours ?? 0) - (contract.guarded ?? 0));
      const pay = served * (contract.payPerHour ?? 0);
      s = withContract(payIsk(s, contractSource(contract), pay, { fleetId: contract.fleetId, systemId: contract.systemId }), id, { guarded: (contract.guarded ?? 0) + served, paid: (contract.paid ?? 0) + pay });
    } else if (contract.kind !== 'protect' && contract.kind !== 'supply' && unitsReady(s, contract) >= unitsLeft(contract)) {
      s = deliverContract(s, id) ?? s;
    }
    contract = contractById(s, id)!;
    const title = contractTitle(s, contract);
    if (isFilled(contract)) {
      const bonus = (contract.bonus ?? 0) + earlyBonus(s, contract, nowMs);
      const paid = Math.round((contract.paid ?? 0) + bonus);
      s = release(payIsk(s, contractSource(contract), bonus, { fleetId: contract.fleetId, systemId: contract.systemId }), contract);
      const counter = CONTRACT_COUNTER[contract.kind];
      if (counter) s = countPath(s, counter);
      s = earnInfluence(s, contract.systemId, CONTRACT_INFLUENCE);
      if (contract.corpId) s = contactFromContract(s, contract.corpId, nowMs);
      let gained = '';
      if (contract.kind === 'warship') {
        const war = takeGround(s, contract);
        s = war.state;
        if (war.system) gained = ` It took ${war.system.name}.`;
      }
      news.push({ title: `${CONTRACT_NAME[contract.kind]} filled: ${title}`, body: `${contractPayer(s, contract)} paid ${formatCredits(paid)}.${gained}`, at: nowMs, tone: 'good', toast: true, systemId: contract.systemId });
    } else if (nowMs >= (contract.dueAt ?? Infinity)) {
      s = release(s, contract);
      news.push({ title: `${CONTRACT_NAME[contract.kind]} ran out: ${title}`, body: (contract.paid ?? 0) > 0 ? `You keep the ${formatCredits(Math.round(contract.paid ?? 0))} already paid.` : 'Nothing was paid.', at: nowMs, tone: 'bad', systemId: contract.systemId });
    }
  }
  return { state: s, news };
}

/** <summary>The corporation behind a contract, when the player has identified it.</summary> */
export function contractCorp(state: GameState, contract: Contract): NpcCorp | null {
  return contract.corpId ? npcCorpById(state.galaxy.seed, contract.corpId) : null;
}
