import { contractsOpen } from '@/game/paths/contracts';
import { routeSlots } from '@/game/tree/traderRules';
import { spareUnits } from '@/game/paths/bound';
import { openContracts, unitsLeft } from '@/game/paths/contract.rules';
import { labKeep, recipeFor } from '@/game/selectors/techLab';
import type { GameState, ShipInstance } from '@/types/game.types';
import type { FocusId } from '@/game/focus/focus.config';
import { fleetSlots, hasFocus } from '@/game/paths/focuses';
import type { Lead, LeadFact, LeadKind, LeadOrder } from '@/game/selectors/leads';
import { KIND_WEIGHT } from '@/game/selectors/leadWeights';
import { ORE_IDS, RESOURCE_REGISTRY, formatCredits, formatResourceAmount } from '@/game/resources/resourceRegistry';
import { MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';
import { canAffordRecipe, jobSeconds, runSecondsIn } from '@/game/systems/manufacturing/manufacturing.logic';
import { BATCH_SIZE_BASE, BATCH_TIME_SECONDS, ORE_YIELD_TABLE } from '@/game/systems/reprocessing/reprocessing.config';
import { batchSeconds, hasFreeLine, runOutputs } from '@/game/tree/industrialistRules';
import { HULL_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { ORE_BELTS } from '@/game/systems/mining/mining.config';
import { rankManufacturingOptions, rankRefiningOptions, refiningOption, type ManufacturingOption } from '@/game/selectors/industry';
import { isSaleStock, selectMarketListings, type MarketGroup } from '@/game/selectors/market';
import { availableStock, getEffectiveSellPrice, getPurchaseQuote, stockAgainstSettled } from '@/game/systems/market/market.logic';
import { shortDuration } from '@/game/selectors/hq';
import { licenceFacts, suggestLicence, withinLicenceBudget } from '@/game/selectors/licences';
import { LICENCES } from '@/game/licences/licences.config';
import { licenceName, licencePrice, licenceStep, meets } from '@/game/licences/licences.logic';
import type { LicenceId, LicenceRequirement } from '@/types/licence.types';

/** <summary>The hull a new corporation is guided toward first: a Hauler, which carries ore home and later flies trade routes.</summary> */
export const HAULER_HULL_ID = 'hauler';

/** <summary>The recipe that builds a Hauler hull.</summary> */
export const HAULER_RECIPE_ID = 'recipe-ship-hauler';

/** <summary>The licences a corporation that builds its own Hauler needs, in the order they are suggested.</summary> */
export const HAULER_LICENCES: readonly LicenceId[] = ['factory', 'refinery', 'haulers'];

/** <summary>The least a sale must be worth, in marks, before Next moves suggests it.</summary> */
export const SELL_LEAD_MIN_VALUE = 500;

/** <summary>The least loot must be worth, in marks, before Next moves suggests selling it at an ordinary price.</summary> */
export const LOOT_LEAD_MIN_VALUE = 2_000;

/** <summary>The most of the bank a Hauler hull bought at HQ may cost.</summary> */
export const HULL_SPEND_SHARE = 0.9;

/** <summary>The most of the bank Next moves suggests spending on factory inputs.</summary> */
export const INPUT_SPEND_SHARE = 0.5;

/** <summary>How many times the best job already in stock a job must earn before Next moves suggests buying inputs for it.</summary> */
export const INPUT_GAIN_RATIO = 1.25;

const MADE_GROUPS: ReadonlySet<MarketGroup> = new Set(['parts', 'modules', 'hulls']);

/** <summary>How far above where it settles a market's stock may be, as a share, before Next moves waits to sell factory goods there.</summary> */
export const FULL_MARKET_SHARE = 1.15;

const LOOT_GROUPS: ReadonlySet<MarketGroup> = new Set(['minerals', 'parts', 'modules', 'datacores']);

/** <summary>How far above its average a price must be, as a fraction, for a sell lead to call it a good price.</summary> */
export const GOOD_PRICE_FRACTION = 0.05;

/** <summary>How many hours of refinery work in ore Next moves keeps at HQ before it suggests selling the rest; ore beyond this is more than the refinery can use soon.</summary> */
export const REFINERY_BUFFER_HOURS = 0.25;

/** <summary>The ore the refinery gets through in an hour without skills.</summary> */
export const REFINERY_ORE_PER_HOUR = BATCH_SIZE_BASE * 3600 / BATCH_TIME_SECONDS;

function refineryBuffer(state: GameState): number {
  return REFINERY_BUFFER_HOURS * REFINERY_ORE_PER_HOUR * BATCH_TIME_SECONDS / batchSeconds(state);
}

const HAULER_PURPOSE = 'A Hauler carries ore home for your miners and later flies trade routes.';
const TRADE_HAULER_PURPOSE = 'A Hauler in a fleet of its own can fly a trade route.';
const TRADE_HAULER_FLEET_NAME = 'Trade Fleet';

const SUPPLY_HAULER_PURPOSE = 'A Hauler in a fleet of its own can fly supply contracts.';

/** <summary>What the next Hauler is for: carrying the miners' ore home, flying a trade route the corporation has a free slot for, or flying supply contracts while every route slot is used.</summary> */
export type HaulerPurpose = 'miners' | 'trade' | 'supply';

/** <summary>The next thing to do toward a corporation's first Hauler, or why nothing can be done yet.</summary> */
export type HaulerStep =
  | { kind: 'licence'; id: LicenceId; step: number }
  | { kind: 'refine'; oreId: string; amount: number; mineralId: string; componentId: string }
  | { kind: 'build'; recipeId: string; quantity: number; have: number; need: number }
  | { kind: 'buy'; resourceId: string; amount: number; cost: number; componentId: string }
  | { kind: 'buy-hull'; cost: number }
  | { kind: 'deploy' }
  | { kind: 'join'; shipId: string; fleetId: string; fleetName: string }
  | { kind: 'form'; shipId: string; purpose: HaulerPurpose }
  | { kind: 'wait'; reason: 'building' | 'minerals' | 'no-fleet' | 'saving' };

function isHauler(ship: ShipInstance): boolean {
  return HULL_DEFINITIONS[ship.shipDefinitionId]?.shipClass === 'hauler';
}

function nameOf(resourceId: string): string {
  return RESOURCE_REGISTRY[resourceId]?.name ?? resourceId;
}

/** <summary>The system of HQ, or where the corporation is when it has none.</summary> */
export function homeSystemId(state: GameState): string {
  return state.systems.factions.homeStationSystemId ?? state.galaxy.currentSystemId;
}

function maxRuns(state: GameState, inputs: Record<string, number>): number {
  return Object.entries(inputs).reduce((lowest, [resourceId, amount]) => Math.min(lowest, Math.floor((state.resources[resourceId] ?? 0) / amount)), Number.POSITIVE_INFINITY);
}

function queuedOutput(state: GameState, resourceId: string): number {
  return state.systems.manufacturing.queue.reduce((sum, job) => sum + (MANUFACTURING_RECIPES[job.recipeId]?.outputs[resourceId] ?? 0) * job.quantity, 0);
}

function refinedFrom(mineralId: string): string[] {
  return ORE_IDS.filter(id => (ORE_YIELD_TABLE[id]?.[mineralId] ?? 0) > 0);
}

function refineryWillMake(state: GameState, mineralId: string): boolean {
  const ores = new Set(refinedFrom(mineralId));
  if (state.systems.reprocessing.queue.some(job => ores.has(job.oreId))) return true;
  if ([...ores].some(id => (state.resources[id] ?? 0) >= BATCH_SIZE_BASE)) return true;
  return Object.values(state.systems.fleet.ships).some(ship =>
    !!ship.assignedBeltId && (ORE_BELTS[ship.assignedBeltId]?.outputs ?? []).some(output => ores.has(output.resourceId)));
}

function buyStepFor(state: GameState, mineralId: string, amount: number, componentId: string): HaulerStep | null {
  if (amount <= 0) return null;
  const quote = getPurchaseQuote(state, mineralId, homeSystemId(state), amount);
  if (!quote) return null;
  return { kind: 'buy', resourceId: mineralId, amount, cost: quote.totalCost, componentId };
}

function refineStepFor(state: GameState, mineralId: string, componentId: string): HaulerStep | null {
  if (!state.unlocks['system-reprocessing'] || state.systems.reprocessing.queue.length > 0) return null;
  const oreId = ORE_IDS
    .filter(id => (ORE_YIELD_TABLE[id]?.[mineralId] ?? 0) > 0 && (state.resources[id] ?? 0) >= BATCH_SIZE_BASE)
    .sort((a, b) => (state.resources[b] ?? 0) - (state.resources[a] ?? 0))[0];
  if (!oreId) return null;
  const amount = Math.floor((state.resources[oreId] ?? 0) / BATCH_SIZE_BASE) * BATCH_SIZE_BASE;
  return { kind: 'refine', oreId, amount, mineralId, componentId };
}

function buysHulls(state: GameState): boolean {
  return !!state.corp.focus && !hasFocus(state, 'industrialist');
}

/**
 * <summary>Says what the corporation's next Hauler is for: the first one carries the miners' ore home; then, for every unused trade route slot, another flies in a fleet of its own; then, for a trader whose supply contracts are open, one more for those. A corporation with a focus and no mining ships skips the one for miners.</summary>
 * <returns>The purpose, or null when no Hauler is needed: every open route slot is used, or a fleet with a Hauler, no mining work and no route is free for one.</returns>
 */
export function haulerPurpose(state: GameState): HaulerPurpose | null {
  const { ships, fleets } = state.systems.fleet;
  const haulers = Object.values(ships).filter(isHauler);
  const mines = !state.corp.focus || Object.values(ships).some(ship => HULL_DEFINITIONS[ship.shipDefinitionId]?.shipClass === 'mining-frigate');
  if (mines && !haulers.some(ship => ship.fleetId !== null)) return 'miners';
  const allRoutes = state.systems.fleet.tradeRoutes ?? [];
  const routes = allRoutes.filter(route => !route.contractId);
  const slotOpen = routes.length < routeSlots(state);
  if (!slotOpen && !(hasFocus(state, 'trader') && contractsOpen(state, 'supply') && allRoutes.length === routes.length)) return null;
  const onRoute = new Set(allRoutes.map(route => route.fleetId));
  const tradeReady = Object.values(fleets).some(fleet =>
    !onRoute.has(fleet.id) && fleet.shipIds.some(id => ships[id] && isHauler(ships[id])) && !fleet.shipIds.some(id => ships[id]?.assignedBeltId));
  return tradeReady ? null : slotOpen ? 'trade' : 'supply';
}

function formStep(state: GameState, shipId: string, purpose: HaulerPurpose): HaulerStep {
  const { fleets } = state.systems.fleet;
  return Object.keys(fleets).length < fleetSlots(state) ? { kind: 'form', shipId, purpose } : { kind: 'wait', reason: 'no-fleet' };
}

/**
 * <summary>Works out the next step toward the corporation's next Hauler: buy the licences it needs, refine minerals, buy the minerals no ore the corporation holds refines into, build its parts, build the hull, deploy it, then add it to the miners' fleet as a hauling wing, or, for a trade Hauler, put it in a fleet of its own. A corporation whose focus is not industry buys the hull at HQ instead of building it.</summary>
 * <returns>The next step, a wait when the step in progress has to finish first, or null when the market is closed or no Hauler is needed.</returns>
 */
export function nextHaulerStep(state: GameState): HaulerStep | null {
  if (!state.unlocks['system-market']) return null;
  const purpose = haulerPurpose(state);
  if (!purpose) return null;
  const loose = Object.values(state.systems.fleet.ships).find(ship => isHauler(ship) && ship.fleetId === null);
  if (loose) {
    if (purpose !== 'miners') return formStep(state, loose.id, purpose);
    const fleet = Object.values(state.systems.fleet.fleets).find(candidate => candidate.currentSystemId === loose.systemId && !candidate.fleetOrder);
    return fleet ? { kind: 'join', shipId: loose.id, fleetId: fleet.id, fleetName: fleet.name } : formStep(state, loose.id, purpose);
  }
  if ((state.resources[HULL_DEFINITIONS[HAULER_HULL_ID]?.resourceId ?? 'ship-hauler'] ?? 0) >= 1) return { kind: 'deploy' };

  const missing = (buysHulls(state) ? (['haulers'] as const) : HAULER_LICENCES).find(id => licenceStep(state, id) === 0);
  if (missing) return withinLicenceBudget(state, missing) ? { kind: 'licence', id: missing, step: 1 } : { kind: 'wait', reason: 'saving' };

  if (buysHulls(state)) {
    const hullId = HULL_DEFINITIONS[HAULER_HULL_ID].resourceId;
    const quote = availableStock(state, hullId, homeSystemId(state)) >= 1 ? getPurchaseQuote(state, hullId, homeSystemId(state), 1) : null;
    return quote && quote.totalCost <= (state.resources.credits ?? 0) * HULL_SPEND_SHARE ? { kind: 'buy-hull', cost: quote.totalCost } : { kind: 'wait', reason: 'saving' };
  }

  if (state.systems.manufacturing.queue.some(job => job.recipeId === HAULER_RECIPE_ID)) return { kind: 'wait', reason: 'building' };
  if (canAffordRecipe(HAULER_RECIPE_ID, 1, state)) return { kind: 'build', recipeId: HAULER_RECIPE_ID, quantity: 1, have: 0, need: 1 };

  let refine: HaulerStep | null = null;
  let buy: HaulerStep | null = null;
  for (const [componentId, need] of Object.entries(MANUFACTURING_RECIPES[HAULER_RECIPE_ID]?.inputs ?? {})) {
    const have = Math.floor(state.resources[componentId] ?? 0) + queuedOutput(state, componentId);
    const missing = need - have;
    if (missing <= 0) continue;
    const recipe = Object.values(MANUFACTURING_RECIPES).find(candidate => !candidate.isTech2 && (candidate.outputs[componentId] ?? 0) > 0);
    if (!recipe) continue;
    const runs = maxRuns(state, recipe.inputs);
    if (runs >= 1) return { kind: 'build', recipeId: recipe.id, quantity: Math.min(missing, runs), have, need };
    for (const [mineralId, perRun] of Object.entries(recipe.inputs)) {
      const short = Math.ceil(perRun * missing - (state.resources[mineralId] ?? 0));
      if (short <= 0) continue;
      if (refineryWillMake(state, mineralId)) {
        refine ??= refineStepFor(state, mineralId, componentId);
      } else {
        buy ??= buyStepFor(state, mineralId, short, componentId);
      }
    }
  }
  return refine ?? buy ?? { kind: 'wait', reason: 'minerals' };
}

/** <summary>Builds a lead carried out at HQ, with no flight.</summary> */
export function hqLead(state: GameState, fields: { id: string; kind: LeadKind; title: string; reason: string; order: LeadOrder; score: number; facts: LeadFact[]; hint?: string; payoff?: Lead['payoff']; fleetId?: string; fleetName?: string; line?: Lead['line'] }): Lead {
  return {
    id: fields.id,
    kind: fields.kind,
    systemId: homeSystemId(state),
    title: fields.title,
    reason: fields.reason,
    fleetId: fields.fleetId ?? '',
    fleetName: fields.fleetName ?? '',
    path: [],
    legSecurity: [],
    travelSeconds: 0,
    payoff: fields.payoff ?? null,
    urgent: false,
    score: fields.score,
    order: fields.order,
    facts: fields.facts,
    hint: fields.hint,
    line: fields.line,
  };
}

/** <summary>The suggestion to buy the next step of a licence.</summary> */
export function licenceLead(state: GameState, licence: LicenceRequirement, line?: Lead['line']): Lead {
  const name = licenceName(licence);
  return hqLead(state, {
    id: `licence|${licence.id}|${licence.step}`,
    kind: 'licence',
    title: `${name} licence`,
    reason: `${LICENCES[licence.id].steps[licence.step - 1].opens}.`,
    order: { type: 'licence', id: licence.id, step: licence.step },
    score: KIND_WEIGHT.licence,
    facts: licenceFacts(state, licence.id),
    hint: formatCredits(licencePrice(state, licence.id) ?? 0),
    line,
  });
}

function nextLicenceLead(state: GameState, step: HaulerStep | null): Lead | null {
  const next = suggestLicence(state);
  if (next && withinLicenceBudget(state, next.id)) return licenceLead(state, next);
  return step?.kind === 'licence' ? licenceLead(state, step) : null;
}

function haulerLeads(state: GameState, step: HaulerStep | null): Lead[] {
  const line: FocusId = haulerPurpose(state) === 'miners' ? 'industrialist' : 'trader';
  return haulerStepLeads(state, step).map(lead => ({ ...lead, line }));
}

function tradeFleetName(state: GameState): string {
  const taken = new Set(Object.values(state.systems.fleet.fleets).map(fleet => fleet.name));
  if (!taken.has(TRADE_HAULER_FLEET_NAME)) return TRADE_HAULER_FLEET_NAME;
  let number = 2;
  while (taken.has(`${TRADE_HAULER_FLEET_NAME} ${number}`)) number += 1;
  return `${TRADE_HAULER_FLEET_NAME} ${number}`;
}

function haulerStepLeads(state: GameState, step: HaulerStep | null): Lead[] {
  if (!step) return [];
  const purpose = haulerPurpose(state);
  if (step.kind === 'buy-hull') {
    return [hqLead(state, {
      id: 'hauler|buy-hull',
      kind: 'ship',
      title: 'Buy a Hauler',
      reason: purpose === 'trade' ? 'You have a free trade route slot and no free fleet to fly it.' : purpose === 'supply' ? 'Every trade fleet is on a route, so none is free for supply contracts.' : HAULER_PURPOSE,
      order: { type: 'buy', resourceId: HULL_DEFINITIONS[HAULER_HULL_ID].resourceId, amount: 1, systemId: homeSystemId(state) },
      score: KIND_WEIGHT.ship + 10,
      facts: [{ label: 'Cost', value: formatCredits(Math.ceil(step.cost)) }, { label: 'Left in the bank', value: formatCredits(Math.floor((state.resources.credits ?? 0) - step.cost)) }],
      hint: formatCredits(Math.ceil(step.cost)),
    })];
  }
  const purposeText = purpose === 'trade' ? TRADE_HAULER_PURPOSE : purpose === 'supply' ? SUPPLY_HAULER_PURPOSE : HAULER_PURPOSE;
  if (step.kind === 'form') {
    const tradeFleet = step.purpose !== 'miners';
    return [hqLead(state, {
      id: `hauler|form|${step.shipId}`,
      kind: 'ship',
      title: tradeFleet ? 'Form a trade fleet with the Hauler' : 'Form a fleet with the Hauler',
      reason: tradeFleet
        ? step.purpose === 'supply' ? SUPPLY_HAULER_PURPOSE : 'Trade routes need a fleet that is not busy mining. In a fleet of its own, the Hauler can fly one.'
        : 'No fleet is free where the Hauler is. In a fleet of its own it can take orders right away.',
      order: { type: 'formFleet', shipId: step.shipId, name: tradeFleet ? tradeFleetName(state) : 'Hauler Fleet' },
      score: KIND_WEIGHT.ship + 20,
      facts: [{ label: 'Ship', value: 'Hauler' }],
    })];
  }
  if (step.kind === 'deploy') {
    return [hqLead(state, {
      id: 'hauler|deploy',
      kind: 'ship',
      title: 'Deploy your Hauler',
      reason: `Your Hauler is waiting in the hangar. Deploying it puts it in space, ready to join a fleet. ${purposeText}`,
      order: { type: 'deploy', hullId: HAULER_HULL_ID },
      score: KIND_WEIGHT.ship + 20,
      facts: [{ label: 'Ship', value: 'Hauler' }],
    })];
  }
  if (step.kind === 'join') {
    return [hqLead(state, {
      id: `hauler|join|${step.shipId}`,
      kind: 'ship',
      title: `Add the Hauler to ${step.fleetName}`,
      reason: `It joins as a hauling wing and carries ${step.fleetName}'s ore to HQ, so the miners keep mining while it flies.`,
      order: { type: 'joinFleet', fleetId: step.fleetId, shipId: step.shipId },
      score: KIND_WEIGHT.ship + 20,
      facts: [{ label: 'Fleet', value: step.fleetName }, { label: 'Joins as', value: 'Hauling wing' }],
      fleetId: step.fleetId,
      fleetName: step.fleetName,
    })];
  }
  if (step.kind === 'build') {
    const recipe = MANUFACTURING_RECIPES[step.recipeId];
    if (!recipe) return [];
    const seconds = jobSeconds(state, recipe.id, step.quantity);
    const isHull = step.recipeId === HAULER_RECIPE_ID;
    return [hqLead(state, {
      id: `hauler|build|${step.recipeId}`,
      kind: 'produce',
      title: isHull ? (purpose !== 'miners' ? 'Build a Hauler for trade' : 'Build your first Hauler') : `Build ${step.quantity} × ${recipe.name}`,
      reason: isHull
        ? `You have every part it needs. ${purposeText}`
        : `A Hauler needs ${step.need} ${recipe.name}${step.need === 1 ? '' : 's'} and you have ${step.have}. ${purposeText}`,
      order: { type: 'build', recipeId: step.recipeId, quantity: step.quantity },
      score: KIND_WEIGHT.produce + 20,
      facts: [
        { label: 'Job', value: shortDuration(seconds) },
        { label: 'Uses', value: Object.entries(recipe.inputs).map(([id, amount]) => `${formatResourceAmount(amount * step.quantity, 0)} ${nameOf(id)}`).join(', ') },
      ],
      hint: shortDuration(seconds),
    })];
  }
  if (step.kind === 'buy') {
    const affordable = (state.resources.credits ?? 0) >= step.cost;
    if (!affordable) return [];
    const mineral = nameOf(step.resourceId);
    return [hqLead(state, {
      id: `hauler|buy|${step.resourceId}`,
      kind: 'sell',
      title: `Buy ${formatResourceAmount(step.amount, 0)} ${mineral}`,
      reason: `${nameOf(step.componentId)} for ${purpose !== 'miners' ? 'a trade Hauler' : 'your first Hauler'} needs ${mineral}, and none of your ore refines into it. The market at HQ sells it.`,
      order: { type: 'buy', resourceId: step.resourceId, amount: step.amount, systemId: homeSystemId(state) },
      score: KIND_WEIGHT.produce + 15,
      facts: [{ label: 'Cost', value: formatCredits(Math.ceil(step.cost)) }, { label: 'For', value: nameOf(step.componentId) }],
      hint: formatCredits(Math.ceil(step.cost)),
    })];
  }
  if (step.kind === 'refine') {
    const batches = step.amount / BATCH_SIZE_BASE;
    return [hqLead(state, {
      id: `hauler|refine|${step.oreId}`,
      kind: 'produce',
      title: `Refine ${formatResourceAmount(step.amount, 0)} ${nameOf(step.oreId)}`,
      reason: `${nameOf(step.componentId)} for ${purpose !== 'miners' ? 'a trade Hauler' : 'your first Hauler'} needs ${nameOf(step.mineralId)}, and ${nameOf(step.oreId)} refines into it.`,
      order: { type: 'refine', oreId: step.oreId, amount: step.amount },
      score: KIND_WEIGHT.produce + 15,
      facts: [{ label: 'Job', value: shortDuration(batches * batchSeconds(state)) }, { label: 'Makes', value: nameOf(step.mineralId) }],
      hint: shortDuration(batches * batchSeconds(state)),
    })];
  }
  return [];
}

function isSideHauler(state: GameState): boolean {
  return hasFocus(state, 'industrialist') && ['trade', 'supply'].includes(haulerPurpose(state) ?? '');
}

function protectedForHauler(state: GameState, step: HaulerStep | null): Set<string> {
  const kept = new Set<string>();
  if (isSideHauler(state)) return kept;
  if (!step || step.kind === 'deploy' || step.kind === 'join' || step.kind === 'form' || step.kind === 'buy-hull') return kept;
  if (step.kind === 'licence' || (step.kind === 'wait' && step.reason === 'saving')) return kept;
  for (const [componentId, need] of Object.entries(MANUFACTURING_RECIPES[HAULER_RECIPE_ID]?.inputs ?? {})) {
    kept.add(componentId);
    if (Math.floor(state.resources[componentId] ?? 0) + queuedOutput(state, componentId) >= need) continue;
    const recipe = Object.values(MANUFACTURING_RECIPES).find(candidate => !candidate.isTech2 && (candidate.outputs[componentId] ?? 0) > 0);
    for (const mineralId of Object.keys(recipe?.inputs ?? {})) kept.add(mineralId);
  }
  return kept;
}

/**
 * <summary>How much of an ore Next moves keeps at HQ for the refinery: enough for the refinery's next hours of work, less what is already queued, when refining it pays more than selling it.</summary>
 * <returns>Units to keep; 0 when the refinery is closed or refining the ore does not pay.</returns>
 */
export function refineryKeep(state: GameState, oreId: string): number {
  if (!state.unlocks['system-reprocessing']) return 0;
  if (refiningOption(state, oreId).profitPerHour <= 0) return 0;
  const queued = state.systems.reprocessing.queue.reduce((sum, job) => sum + job.amount, 0);
  return Math.max(0, refineryBuffer(state) - queued);
}

/**
 * <summary>Tells which recipes Next moves leaves alone because they would use up or be parts saved for the next Hauler. Building and buying inputs follow the same rule, so inputs are never bought for a job that is then held back.</summary>
 * <returns>A test that is true for a recipe that may be suggested.</returns>
 */
function openRecipe(state: GameState, step: HaulerStep | null): (recipeId: string) => boolean {
  const kept = protectedForHauler(state, step);
  const parts = new Set(kept.size > 0 ? Object.keys(MANUFACTURING_RECIPES[HAULER_RECIPE_ID]?.inputs ?? {}) : []);
  return recipeId => {
    const recipe = MANUFACTURING_RECIPES[recipeId];
    if (!recipe || kept.has(Object.keys(recipe.outputs)[0] ?? '')) return false;
    return !Object.keys(recipe.inputs).some(id => parts.has(id));
  };
}

function hourlyEarnings(option: ManufacturingOption): number {
  return (option.profitPerHour ?? 0) * Math.min(1, option.maxRuns * option.secondsPerRun / 3600);
}

/**
 * <summary>The factory job that earns most over the next hour from what is already in stock. A job the stock covers for only a few minutes counts for those minutes.</summary>
 * <returns>The job, or null when nothing in stock makes a profit.</returns>
 */
function bestReadyJob(state: GameState, step: HaulerStep | null): ManufacturingOption | null {
  const open = openRecipe(state, step);
  return rankManufacturingOptions(state)
    .filter(option => hourlyEarnings(option) > 0 && open(option.recipeId))
    .sort((a, b) => hourlyEarnings(b) - hourlyEarnings(a))[0] ?? null;
}

/** <summary>What an hour of the factory's best ordinary job earns, in marks, whether its inputs are in stock or have to be bought.</summary> */
export function factoryRate(state: GameState): number {
  const ready = bestReadyJob(state, nextHaulerStep(state));
  return Math.max(0, ready ? hourlyEarnings(ready) : 0, bestInputsJob(state)?.perHour ?? 0);
}

/** <summary>An hour of factory work that pays even after buying what is missing for it at HQ.</summary> */
export interface InputsJob {
  recipeId: string;
  name: string;
  runs: number;
  items: Array<{ resourceId: string; amount: number }>;
  cost: number;
  perHour: number;
}

/** <summary>What it takes to have the inputs of some runs of a recipe in stock: the goods to buy in a system, their cost and the worth of what is already held; null when its market can't supply them.</summary> */
export function quoteInputs(state: GameState, inputs: Record<string, number>, runs: number, systemId: string): { items: InputsJob['items']; cost: number; usedValue: number } | null {
  const items: InputsJob['items'] = [];
  let cost = 0;
  let usedValue = 0;
  for (const [resourceId, perRun] of Object.entries(inputs)) {
    const need = perRun * runs;
    const held = Math.min(need, Math.floor(state.resources[resourceId] ?? 0));
    usedValue += held * getEffectiveSellPrice(state, resourceId);
    const missing = Math.ceil(need - held);
    if (missing <= 0) continue;
    const quote = availableStock(state, resourceId, systemId) >= missing ? getPurchaseQuote(state, resourceId, systemId, missing) : null;
    if (!quote) return null;
    cost += quote.totalCost;
    items.push({ resourceId, amount: missing });
  }
  return { items, cost, usedValue };
}

/**
 * <summary>The best hour of factory work that needs inputs HQ is short of, and still pays after buying them, within the share of the bank Next moves spends on inputs. Jobs that need nothing bought, and jobs held back for the next Hauler, are left out.</summary>
 * <remarks>Nothing is worth buying while a job the stock already covers earns nearly as much, so inputs bought for one job are used before more are suggested. Jobs are ranked by what they earn once their inputs are in stock, the way builds are ranked, so the job bought for is the one suggested next. A job is as long as the market's supply and that share of the bank allow, up to an hour.</remarks>
 * <param name="state">The game state.</param>
 * <returns>The job, or null when the factory is closed or no such job pays better than the stock's best.</returns>
 */
export function bestInputsJob(state: GameState): InputsJob | null {
  if (!state.unlocks['system-manufacturing'] || !state.systems.factions.homeStationId) return null;
  const systemId = homeSystemId(state);
  const budget = (state.resources.credits ?? 0) * INPUT_SPEND_SHARE;
  const step = nextHaulerStep(state);
  const open = openRecipe(state, step);
  const ready = bestReadyJob(state, step);
  const floor = ready ? hourlyEarnings(ready) * INPUT_GAIN_RATIO : 0;
  let best: InputsJob | null = null;
  let bestOnceBought = 0;
  for (const recipe of Object.values(MANUFACTURING_RECIPES)) {
    if (recipe.isTech2 || !open(recipe.id)) continue;
    if (!meets(state, recipe.requiredLicence)) continue;
    const supplied = Object.entries(recipe.inputs).reduce((lowest, [id, perRun]) => Math.min(lowest, Math.floor(((state.resources[id] ?? 0) + availableStock(state, id, systemId)) / perRun)), Number.POSITIVE_INFINITY);
    const secondsPerRun = runSecondsIn(state, recipe.id, 3600, supplied);
    const wanted = Math.min(supplied, Math.max(1, Math.floor(3600 / secondsPerRun)));
    let runs = wanted;
    let quote = quoteInputs(state, recipe.inputs, runs, systemId);
    if (quote && quote.cost > budget) {
      runs = Math.floor(wanted * budget / quote.cost);
      quote = quoteInputs(state, recipe.inputs, runs, systemId);
    }
    if (runs < 1 || !quote || quote.items.length === 0 || quote.cost > budget) continue;
    const { items, cost, usedValue } = quote;
    const hours = Math.max(1, secondsPerRun * runs / 3600);
    const revenue = Object.entries(runOutputs(state, recipe)).reduce((sum, [id, amount]) => sum + getEffectiveSellPrice(state, id) * amount * runs, 0);
    const heldValue = Object.entries(recipe.inputs).reduce((sum, [id, perRun]) => sum + getEffectiveSellPrice(state, id) * perRun * runs, 0);
    const perHour = (revenue - usedValue - cost) / hours;
    const onceBought = (revenue - heldValue) / hours;
    if (perHour <= floor || onceBought <= bestOnceBought) continue;
    bestOnceBought = onceBought;
    best = { recipeId: recipe.id, name: recipe.name, runs, items, cost, perHour };
  }
  return best;
}

/**
 * <summary>What an industrialist's factory needs for an hour of the jobs Next moves would suggest: the best one the stock allows and the best one worth buying inputs for, plus the inputs of orders taken, research cores for the lab, and the parts of a trade Hauler while one is wanted. Sell leads leave this much in stock, so nothing is sold only to be bought back.</summary>
 * <param name="state">The game state.</param>
 * <returns>Units to keep by resource; empty for other focuses or while the factory is closed.</returns>
 */
export function factoryKeep(state: GameState): Map<string, number> {
  const keep = new Map<string, number>();
  if (!hasFocus(state, 'industrialist') || !state.unlocks['system-manufacturing']) return keep;
  const ready = bestReadyJob(state, nextHaulerStep(state))?.recipeId;
  for (const recipeId of [ready, bestInputsJob(state)?.recipeId]) {
    const recipe = recipeId ? MANUFACTURING_RECIPES[recipeId] : undefined;
    if (!recipe) continue;
    const runs = Math.max(1, Math.floor(3600 / runSecondsIn(state, recipe.id, 3600)));
    for (const [resourceId, perRun] of Object.entries(recipe.inputs)) keep.set(resourceId, Math.max(keep.get(resourceId) ?? 0, perRun * runs));
  }
  for (const contract of openContracts(state)) {
    if (contract.kind === 'supply' || contract.kind === 'protect') continue;
    const recipe = MANUFACTURING_RECIPES[recipeFor(contract.resourceId) ?? ''];
    for (const [resourceId, perRun] of Object.entries(recipe?.inputs ?? {})) keep.set(resourceId, Math.max(keep.get(resourceId) ?? 0, perRun * unitsLeft(contract)));
  }
  for (const [resourceId, amount] of Object.entries(labKeep(state))) keep.set(resourceId, amount);
  if (isSideHauler(state)) {
    for (const [partId, need] of Object.entries(MANUFACTURING_RECIPES[HAULER_RECIPE_ID]?.inputs ?? {})) keep.set(partId, Math.max(keep.get(partId) ?? 0, need));
  }
  return keep;
}

function sellLead(state: GameState, step: HaulerStep | null): Lead | null {
  if (!state.unlocks['system-market']) return null;
  const ores = new Set<string>(ORE_IDS);
  const kept = protectedForHauler(state, step);
  if (step) kept.add(HULL_DEFINITIONS[HAULER_HULL_ID]?.resourceId ?? 'ship-hauler');
  const forFactory = factoryKeep(state);
  const sellsMade = hasFocus(state, 'industrialist');
  const sellsLoot = hasFocus(state, 'mercenary') || hasFocus(state, 'explorer');
  const best = selectMarketListings(state, homeSystemId(state))
    .map(listing => {
      const ore = ores.has(listing.resourceId);
      const forRefinery = ore ? refineryKeep(state, listing.resourceId) : 0;
      const keep = Math.max(listing.autoSell ? listing.keep : 0, forRefinery, forFactory.get(listing.resourceId) ?? 0);
      return { listing, ore, loot: sellsLoot && LOOT_GROUPS.has(listing.group), made: sellsMade && MADE_GROUPS.has(listing.group), forRefinery, amount: Math.floor(Math.min(listing.stock, spareUnits(state, listing.resourceId)) - keep) };
    })
    .filter(({ listing, amount }) => amount > 0 && listing.unitPrice * amount >= SELL_LEAD_MIN_VALUE && !kept.has(listing.resourceId) && isSaleStock(state, listing.group))
    .filter(({ listing, ore, loot, made, amount }) => listing.vsAverage >= GOOD_PRICE_FRACTION || ore || ((loot || (made && stockAgainstSettled(state, listing.resourceId, homeSystemId(state)) <= FULL_MARKET_SHARE)) && listing.unitPrice * amount >= LOOT_LEAD_MIN_VALUE))
    .filter(({ listing, ore, loot }) => !((ore || loot) && listing.autoSell))
    .sort((a, b) => b.listing.unitPrice * b.amount - a.listing.unitPrice * a.amount)[0];
  if (!best) return null;
  const { listing, amount, ore, loot, forRefinery } = best;
  const name = nameOf(listing.resourceId);
  const value = listing.unitPrice * amount;
  const goodPrice = listing.vsAverage >= GOOD_PRICE_FRACTION;
  const soldBefore = (state.systems.market.lifetimeSold?.[listing.resourceId] ?? 0) > 0;
  const refineryComing = !state.unlocks['system-reprocessing'] && step !== null;
  if ((ore || loot) && soldBefore && !listing.autoSell && (loot || !refineryComing)) {
    const refines = ore && !!state.unlocks['system-reprocessing'] && refiningOption(state, listing.resourceId).profitPerHour > 0;
    const keep = Math.round(refines ? refineryBuffer(state) : 0);
    return hqLead(state, {
      id: `autosell|${listing.resourceId}`,
      kind: 'sell',
      title: `Auto-sell ${name}`,
      reason: keep > 0
        ? `Your miners bring in more ${name} than the refinery can use. Auto-sell sells the extra as it lands and keeps ${formatResourceAmount(keep, 0)} so the refinery always has work.`
        : `${name} keeps landing at HQ. Auto-sell sells it as it arrives, so you don't have to.`,
      order: { type: 'autoSell', resourceId: listing.resourceId, keep },
      score: KIND_WEIGHT.sell + (goodPrice ? 20 : 0),
      facts: [{ label: 'Keeps', value: keep > 0 ? `${formatResourceAmount(keep, 0)} ${name}` : 'None' }, { label: 'Price', value: `${formatCredits(listing.unitPrice)} each` }],
      payoff: { amount: value, unit: 'isk' },
    });
  }
  const reason = goodPrice
    ? `${name} sells for ${Math.round(listing.vsAverage * 100)}% above its average at HQ right now.`
    : forRefinery > 0
      ? `${formatResourceAmount(amount, 0)} ${name} is more than the refinery can get through soon. Selling it turns it into marks now.`
      : `${formatResourceAmount(amount, 0)} ${name} is waiting at HQ. Selling turns it into marks for ships and pilots.`;
  return hqLead(state, {
    id: `sell|${listing.resourceId}`,
    kind: 'sell',
    title: `Sell ${formatResourceAmount(amount, 0)} ${name}`,
    reason,
    order: { type: 'sell', resourceId: listing.resourceId, amount, systemId: homeSystemId(state) },
    score: KIND_WEIGHT.sell + (goodPrice ? 20 : 0),
    facts: [{ label: 'Price', value: `${formatCredits(listing.unitPrice)} each` }],
    payoff: { amount: value, unit: 'isk' },
  });
}

function produceLeads(state: GameState, step: HaulerStep | null): Lead[] {
  const leads: Lead[] = [];
  if (!state.systems.factions.homeStationId) return leads;
  if (state.unlocks['system-reprocessing'] && state.systems.reprocessing.queue.length === 0 && (step?.kind !== 'refine' || isSideHauler(state))) {
    const best = rankRefiningOptions(state)[0];
    if (best && best.profitPerHour > 0) {
      leads.push(hqLead(state, {
        id: `refine|${best.oreId}`,
        kind: 'produce',
        title: `Refine ${formatResourceAmount(best.batches * BATCH_SIZE_BASE, 0)} ${nameOf(best.oreId)}`,
        reason: `The refinery is idle. Its minerals are worth more than ${nameOf(best.oreId)} sold as it is.`,
        order: { type: 'refine', oreId: best.oreId, amount: best.batches * BATCH_SIZE_BASE },
        score: KIND_WEIGHT.produce,
        facts: [{ label: 'Job', value: shortDuration(best.secondsOfWork) }],
        payoff: { amount: best.profitPerHour, unit: 'isk-hour' },
      }));
    }
  }
  if (state.unlocks['system-manufacturing'] && hasFreeLine(state) && (step?.kind !== 'build' || isSideHauler(state))) {
    const best = bestReadyJob(state, step);
    if (best) {
      const quantity = Math.max(1, Math.min(best.maxRuns, Math.floor(3600 / Math.max(1, best.secondsPerRun))));
      leads.push(hqLead(state, {
        id: `build|${best.recipeId}`,
        kind: 'produce',
        title: `Build ${quantity} × ${best.name}`,
        reason: 'The factory is idle. This is the most profitable job you can afford right now.',
        order: { type: 'build', recipeId: best.recipeId, quantity },
        score: KIND_WEIGHT.produce - 5,
        facts: [{ label: 'Job', value: shortDuration(best.secondsPerRun * quantity) }],
        payoff: { amount: best.profitPerHour ?? 0, unit: 'isk-hour' },
      }));
    }
  }
  return leads;
}

function refineryFloorLead(state: GameState): Lead | null {
  if (!state.unlocks['system-reprocessing']) return null;
  const keep = Math.round(refineryBuffer(state));
  const oreId = ORE_IDS.find(id => {
    const settings = state.systems.market.autoSell?.[id];
    return !!settings?.enabled && (settings.threshold ?? 0) < keep && refineryKeep(state, id) > 0;
  });
  if (!oreId) return null;
  const name = nameOf(oreId);
  return hqLead(state, {
    id: `autosell-floor|${oreId}`,
    kind: 'produce',
    title: `Keep ${name} for the refinery`,
    reason: `Auto-sell sells ${name} before the refinery can use it, and refined minerals are worth more. Keeping ${formatResourceAmount(keep, 0)} at HQ keeps the refinery busy; auto-sell still sells the rest.`,
    order: { type: 'autoSell', resourceId: oreId, keep },
    score: KIND_WEIGHT.produce + 10,
    facts: [{ label: 'Keeps', value: `${formatResourceAmount(keep, 0)} ${name}` }],
  });
}

/**
 * <summary>Leads for growing the corporation from HQ, worked out from the same numbers as the HQ cards: the next licence the bank can carry, the next step toward a first Hauler, a sale worth making, and jobs for an idle refinery or factory.</summary>
 * <returns>Leads in no particular order; selectLeads sorts them with the rest.</returns>
 */
export function growthLeads(state: GameState): Lead[] {
  const step = nextHaulerStep(state);
  return [nextLicenceLead(state, step), ...haulerLeads(state, step), sellLead(state, step), refineryFloorLead(state), ...produceLeads(state, step)].filter((lead): lead is Lead => lead !== null);
}
