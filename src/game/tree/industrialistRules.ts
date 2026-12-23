import { RESOURCE_REGISTRY } from '@/game/resources/resourceRegistry';
import { BLUEPRINT_DEFINITIONS } from '@/game/systems/manufacturing/manufacturing.config';
import { BATCH_TIME_SECONDS } from '@/game/systems/reprocessing/reprocessing.config';
import { openContracts, unitsLeft } from '@/game/paths/contract.rules';
import { pathsOf, withPaths } from '@/game/paths/ranks';
import { treeValue } from '@/game/tree/effects';
import type { Blueprint, GameState, ManufacturingRecipeDefinition, PlayerFleet, TradeRoute } from '@/types/game.types';

/** <summary>Goods and how much of each.</summary> */
export type Goods = Record<string, number>;

/** <summary>The fewest runs a job needs to count as big.</summary> */
export const BIG_JOB_RUNS = 10;

/** <summary>The fewest ships that must mine together for skills about big mining fleets.</summary> */
export const BIG_MINING_FLEET = 4;

const MAKE_KEY = { component: 'makeParts', ship: 'makeShips', module: 'makeModules', ammo: 'makeModules' } as const;
const SELL_KEY: Readonly<Record<string, 'sellOre' | 'sellMinerals' | 'sellParts' | 'sellModules' | 'sellShips'>> = {
  'ore-highsec': 'sellOre', 'ore-lowsec': 'sellOre', 'ore-nullsec': 'sellOre', mineral: 'sellMinerals', component: 'sellParts', module: 'sellModules', ship: 'sellShips',
};
const COMMON_MINERALS: ReadonlySet<string> = new Set(['ferrite', 'silite']);

/** <summary>The research level of the blueprint behind a recipe. An Advanced recipe counts the level of the blueprint that opened it.</summary> */
export function knownLevel(state: GameState, recipe: ManufacturingRecipeDefinition): number {
  const itemId = recipe.isTech2 ? Object.keys(BLUEPRINT_DEFINITIONS).find(id => BLUEPRINT_DEFINITIONS[id].t2RecipeId === recipe.id) : recipe.id;
  return state.systems.manufacturing.blueprints.find(blueprint => blueprint.itemId === itemId && blueprint.type === 'original')?.researchLevel ?? 0;
}

function isOrdered(state: GameState, recipe: ManufacturingRecipeDefinition): boolean {
  return openContracts(state).some(contract => contract.kind !== 'supply' && contract.kind !== 'protect' && !!contract.resourceId && contract.resourceId in recipe.outputs && unitsLeft(contract) > 0);
}

function isLined(state: GameState, recipeId: string): boolean {
  return (state.systems.fleet.tradeRoutes ?? []).some(route => route.recipeId === recipeId);
}

/** <summary>For forecasts: the state as if a supply line for a recipe were running, when a skill makes that count.</summary> */
export function withLineFor(state: GameState, recipeId: string): GameState {
  if (!treeValue(state, 'lineMake') || isLined(state, recipeId)) return state;
  const { fleet } = state.systems;
  return { ...state, systems: { ...state.systems, fleet: { ...fleet, tradeRoutes: [...(fleet.tradeRoutes ?? []), { recipeId } as TradeRoute] } } };
}

/** <summary>How fast skills let a job go, as a multiple of its factory line's speed.</summary>
 * <param name="runs">The runs of the job.</param>
 */
export function jobSpeed(state: GameState, recipe: ManufacturingRecipeDefinition, runs: number): number {
  const mining = treeValue(state, 'makeMining');
  const refining = treeValue(state, 'makeRefining');
  const ordered = treeValue(state, 'makeOrdered');
  const known = treeValue(state, 'makeKnown');
  const lined = treeValue(state, 'lineMake');
  return Math.max(0.2, 1
    + treeValue(state, MAKE_KEY[recipe.category])
    + (recipe.isTech2 ? treeValue(state, 'makeTech') : 0)
    + treeValue(state, runs >= BIG_JOB_RUNS ? 'makeBig' : 'makeSmall')
    + (mining && Object.values(state.systems.fleet.ships).some(ship => ship.activity === 'mining') ? mining : 0)
    + (refining && state.systems.reprocessing.queue.length > 0 ? refining : 0)
    + (ordered && isOrdered(state, recipe) ? ordered : 0)
    + (lined && isLined(state, recipe.id) ? lined : 0)
    + (known ? known * knownLevel(state, recipe) : 0));
}

/** <summary>What a finished job leaves through skills besides its goods: more of them, and some of its inputs back.</summary> */
export function jobExtras(state: GameState, recipe: ManufacturingRecipeDefinition, runs: number): Goods {
  const more = (recipe.category === 'component' ? treeValue(state, 'moreParts') : recipe.category === 'module' ? treeValue(state, 'moreModules') : 0) + (recipe.isTech2 ? treeValue(state, 'moreTech') : 0);
  const known = treeValue(state, 'giveBackKnown');
  const back = treeValue(state, 'giveBack') + (recipe.isTech2 ? treeValue(state, 'giveBackTech') : 0) + (known ? known * knownLevel(state, recipe) : 0);
  const extras: Goods = {};
  if (more > 0) for (const [id, amount] of Object.entries(recipe.outputs)) extras[id] = amount * runs * more;
  if (back > 0) for (const [id, amount] of Object.entries(recipe.inputs)) extras[id] = (extras[id] ?? 0) + amount * runs * back;
  return extras;
}

/** <summary>Everything one run of a recipe leaves on average: its goods and what skills add.</summary> */
export function runOutputs(state: GameState, recipe: ManufacturingRecipeDefinition): Goods {
  const all = { ...recipe.outputs };
  for (const [id, amount] of Object.entries(jobExtras(state, recipe, 1))) all[id] = (all[id] ?? 0) + amount;
  return all;
}

/** <summary>Factory lines at HQ.</summary> */
export function hqLines(state: GameState): number {
  return 1 + treeValue(state, 'lines');
}

/** <summary>True while a factory line at HQ has nothing to do.</summary> */
export function hasFreeLine(state: GameState): boolean {
  return state.systems.manufacturing.queue.length < hqLines(state);
}

/** <summary>Seconds the refinery takes for a batch.</summary> */
export function batchSeconds(state: GameState): number {
  return BATCH_TIME_SECONDS / Math.max(0.2, 1 + treeValue(state, 'refineSpeed'));
}

/** <summary>How much of a mineral refining gives through skills about single minerals, as a multiple.</summary> */
export function mineralShare(state: GameState, mineralId: string): number {
  return Math.max(0, 1 + treeValue(state, COMMON_MINERALS.has(mineralId) ? 'refineCommon' : 'refineRare'));
}

/** <summary>What some batches of ore leave besides their minerals.</summary> */
export function batchExtras(state: GameState, batches: number): Goods {
  const noxium = treeValue(state, 'slagNoxium');
  const morphite = treeValue(state, 'slagMorphite');
  return { ...(noxium > 0 ? { noxium: noxium * batches } : {}), ...(morphite > 0 ? { morphite: morphite * batches / 10 } : {}) };
}

/** <summary>Adds fractions of goods to stock: whole units at once, and the rest once it has grown into a unit.</summary>
 * <returns>The new state and the whole units added.</returns>
 */
export function addShares(state: GameState, goods: Goods): { state: GameState; added: Goods } {
  if (Object.keys(goods).length === 0) return { state, added: {} };
  const leftovers = { ...pathsOf(state).leftovers };
  const resources = { ...state.resources };
  const added: Goods = {};
  for (const [id, amount] of Object.entries(goods)) {
    const total = (leftovers[id] ?? 0) + amount;
    const whole = Math.floor(total + 1e-6);
    leftovers[id] = Math.max(0, total - whole);
    if (whole <= 0) continue;
    added[id] = whole;
    resources[id] = (resources[id] ?? 0) + whole;
  }
  return { state: { ...withPaths(state, { leftovers }), resources }, added };
}

/** <summary>What skills add to a fleet's ore: for many ships mining together and for belts in HQ's system.</summary>
 * <param name="fleet">The fleet, or null for a ship without one.</param>
 * <param name="systemId">Where it mines.</param>
 */
export function fleetOreBonus(state: GameState, fleet: PlayerFleet | null | undefined, systemId: string): number {
  const many = treeValue(state, 'mineMany');
  const home = treeValue(state, 'mineHome');
  if (!many && !home) return 1;
  const { ships } = state.systems.fleet;
  const crowd = many && fleet ? fleet.shipIds.filter(id => ships[id]?.activity === 'mining').length : 0;
  return 1 + (crowd >= BIG_MINING_FLEET ? many : 0) + (systemId === state.systems.factions.homeStationSystemId ? home : 0);
}

/** <summary>Remembers goods bought into HQ's stock, so that skills about selling don't pay for buying and selling the same goods.</summary> */
export function markBought(before: GameState, after: GameState, resourceId: string): GameState {
  const units = (after.resources[resourceId] ?? 0) - (before.resources[resourceId] ?? 0);
  const { bought } = pathsOf(after);
  return units > 0 ? withPaths(after, { bought: { ...bought, [resourceId]: Math.min(bought?.[resourceId] ?? 0, before.resources[resourceId] ?? 0) + units } }) : after;
}

/** <summary>Forgets bought goods that are used up or sold.</summary> */
export function settleBought(state: GameState): GameState {
  const entries = Object.entries(pathsOf(state).bought ?? {});
  if (!entries.some(([id, units]) => units > (state.resources[id] ?? 0))) return state;
  return withPaths(state, { bought: Object.fromEntries(entries.map(([id, units]) => [id, Math.min(units, state.resources[id] ?? 0)] as const).filter(([, units]) => units > 0)) });
}

/** <summary>How much more goods fetch when sold from HQ, as a multiple. Goods that were bought there are sold last and fetch no more.</summary>
 * <param name="amount">The units sold.</param>
 */
export function sellShare(state: GameState, resourceId: string, amount = 1): number {
  const key = SELL_KEY[RESOURCE_REGISTRY[resourceId]?.category ?? ''];
  const extra = key ? treeValue(state, key) : 0;
  if (!extra || amount <= 0) return 1;
  const bought = pathsOf(state).bought?.[resourceId] ?? 0;
  return 1 + extra * (1 - Math.min(bought, Math.max(0, amount - Math.max(0, (state.resources[resourceId] ?? 0) - bought))) / amount);
}

/** <summary>What a good costs when the player buys it, as a multiple of its price.</summary> */
export function buyShare(state: GameState, resourceId: string): number {
  const category = RESOURCE_REGISTRY[resourceId]?.category;
  return category === 'mineral' || category === 'component' ? 1 - treeValue(state, 'buyInputs') : 1;
}

/** <summary>The most runs a blueprint copy can hold.</summary> */
export function maxCopyRuns(state: GameState): number {
  return 10 + treeValue(state, 'copyRuns');
}

/** <summary>True when Advanced jobs can be built from a blueprint: a copy, or the original with a skill for it.</summary> */
export function buildsTech(state: GameState, blueprint: Blueprint, recipeId: string): boolean {
  return blueprint.itemId === recipeId && blueprint.tier === 2 && !blueprint.isLocked && (blueprint.type === 'copy' || treeValue(state, 'noCopies') > 0);
}
