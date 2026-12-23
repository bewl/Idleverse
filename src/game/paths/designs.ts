import type { GameState, HullDefinition } from '@/types/game.types';
import type { DesignTrait, ShipDesign } from '@/types/paths.types';
import { HULL_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { MANUFACTURING_RECIPES, RECIPE_ORDER } from '@/game/systems/manufacturing/manufacturing.config';
import { RESOURCE_REGISTRY, SHIP_RESOURCE_IDS } from '@/game/resources/resourceRegistry';
import { regionHasStep } from '@/game/paths/charter.rules';
import { countPath, pathsOf, rankOpens, withPaths } from '@/game/paths/ranks';
import { treeValue } from '@/game/tree/effects';

/** <summary>The most ship designs a corporation keeps.</summary> */
export const MAX_DESIGNS = 8;

/** <summary>Traits a design gets.</summary> */
export const DESIGN_TRAITS = 2;

/** <summary>What each trait adds to the hull's market price.</summary> */
export const TRAIT_PRICE = 0.18;

/** <summary>What each trait adds to the cost of building, as a share of the hull's price.</summary> */
export const TRAIT_COST = 0.07;

/** <summary>The hulls designs can start from.</summary> */
export const DESIGN_HULLS = ['shuttle', 'frigate', 'mining-frigate', 'hauler', 'destroyer', 'cruiser', 'exhumer'] as const;

/** <summary>One trait: what it raises, what it lowers, and the part it needs.</summary> */
export interface TraitDefinition {
  id: DesignTrait;
  name: string;
  gives: string;
  costs: string;
  partId: string;
  apply: (hull: HullDefinition) => HullDefinition;
}

const scaled = (value: number, factor: number) => Math.round(value * factor * 100) / 100;

/** <summary>Every trait a design can have.</summary> */
export const TRAITS: Readonly<Record<DesignTrait, TraitDefinition>> = {
  guns: { id: 'guns', name: 'Heavy guns', gives: '+25% combat', costs: '−20% cargo', partId: 'targeting-bus', apply: hull => ({ ...hull, baseCombatRating: scaled(hull.baseCombatRating, 1.25), baseCargoMultiplier: scaled(hull.baseCargoMultiplier, 0.8) }) },
  holds: { id: 'holds', name: 'Deep holds', gives: '+30% cargo', costs: '−10 points warp speed', partId: 'hull-plate', apply: hull => ({ ...hull, baseCargoMultiplier: scaled(hull.baseCargoMultiplier, 1.3), warpSpeedBonus: scaled(hull.warpSpeedBonus - 0.1, 1) }) },
  lasers: { id: 'lasers', name: 'Wide lasers', gives: '+25% mining', costs: '−20% combat', partId: 'mining-laser', apply: hull => ({ ...hull, baseMiningBonus: scaled(hull.baseMiningBonus, 1.25), baseCombatRating: scaled(hull.baseCombatRating, 0.8) }) },
  drive: { id: 'drive', name: 'Tuned drive', gives: '+20 points warp speed', costs: '−10% combat, −10% mining', partId: 'thruster-node', apply: hull => ({ ...hull, warpSpeedBonus: scaled(hull.warpSpeedBonus + 0.2, 1), baseCombatRating: scaled(hull.baseCombatRating, 0.9), baseMiningBonus: scaled(hull.baseMiningBonus, 0.9) }) },
  sensors: { id: 'sensors', name: 'Long sensors', gives: '+60% sensors', costs: '−20% mining', partId: 'sensor-cluster', apply: hull => ({ ...hull, baseSensorStrength: scaled(hull.baseSensorStrength, 1.6), baseMiningBonus: scaled(hull.baseMiningBonus, 0.8) }) },
  mounts: { id: 'mounts', name: 'Spare mounts', gives: '+1 mount and +1 frame slot', costs: '−15% cargo, −10% combat', partId: 'reactor-lattice', apply: hull => ({ ...hull, moduleSlots: { ...hull.moduleSlots, high: hull.moduleSlots.high + 1, low: hull.moduleSlots.low + 1 }, baseCargoMultiplier: scaled(hull.baseCargoMultiplier, 0.85), baseCombatRating: scaled(hull.baseCombatRating, 0.9) }) },
};

/** <summary>The corporation's ship designs.</summary> */
export function designsOf(state: GameState): readonly ShipDesign[] {
  return pathsOf(state).designs ?? [];
}

/** <summary>How many traits a new design gets: one more where a charter's fourth Great Foundry step is taken, and what skills add.</summary> */
export function traitSlots(state: GameState): number {
  return DESIGN_TRAITS + treeValue(state, 'designTraits') + ((pathsOf(state).charters ?? []).some(charter => regionHasStep(state, charter.regionIndex, 'forge', 4)) ? 1 : 0);
}

/** <summary>The hull a design makes.</summary> */
export function designedHull(design: Pick<ShipDesign, 'id' | 'name' | 'hullId' | 'traits'>): HullDefinition {
  const shaped = design.traits.reduce((hull, trait) => TRAITS[trait].apply(hull), HULL_DEFINITIONS[design.hullId]);
  return { ...shaped, id: design.id, name: design.name, resourceId: `ship-${design.id}`, description: `${HULL_DEFINITIONS[design.hullId].name} design with ${design.traits.map(trait => TRAITS[trait].name.toLowerCase()).join(', ')}.` };
}

/** <summary>The most designs a corporation can have.</summary> */
export function maxDesigns(state: GameState): number {
  return Math.max(1, MAX_DESIGNS + treeValue(state, 'designMax'));
}

/** <summary>What one ship of a design sells for at base price.</summary>
 * <param name="count">How many designs there are, for skills about having only one.</param>
 */
export function designPrice(state: GameState, hullId: string, traits: readonly DesignTrait[], count = designsOf(state).length): number {
  const base = state.systems.market.prices[HULL_DEFINITIONS[hullId].resourceId] ?? 0;
  return Math.round(base * (1 + (TRAIT_PRICE + treeValue(state, 'traitPrice')) * traits.length) * (count <= 1 ? 1 + treeValue(state, 'soleDesign') : 1) / 100) * 100;
}

/** <summary>The parts one ship of a design takes: the hull's own, and more for each trait.</summary> */
export function designInputs(state: GameState, hullId: string, traits: readonly DesignTrait[]): Record<string, number> {
  const { prices } = state.systems.market;
  const base = prices[HULL_DEFINITIONS[hullId].resourceId] ?? 0;
  const inputs = { ...MANUFACTURING_RECIPES[`recipe-ship-${hullId}`].inputs };
  for (const trait of traits) {
    const { partId } = TRAITS[trait];
    inputs[partId] = (inputs[partId] ?? 0) + Math.max(1, Math.round((base * TRAIT_COST * (1 - treeValue(state, 'traitCost'))) / Math.max(1, prices[partId] ?? 1)));
  }
  return inputs;
}

function forget(id: string): void {
  delete HULL_DEFINITIONS[id];
  delete RESOURCE_REGISTRY[`ship-${id}`];
  delete MANUFACTURING_RECIPES[`recipe-ship-${id}`];
}

/** <summary>Makes the game's ship, goods and recipe lists hold exactly the corporation's own designs besides the built-in ones. Called when a game is loaded, founded, gets a new design or changes its skills.</summary> */
export function syncDesigns(state: GameState): GameState {
  for (const id of Object.keys(HULL_DEFINITIONS)) if (id.startsWith('design-')) forget(id);
  for (const list of [SHIP_RESOURCE_IDS, RECIPE_ORDER]) for (let i = list.length - 1; i >= 0; i--) if (list[i].includes('ship-design-')) list.splice(i, 1);
  const designs = designsOf(state);
  if (designs.length === 0) return state;
  const prices = { ...state.systems.market.prices };
  for (const design of designs) {
    const hull = designedHull(design);
    const recipeId = `recipe-ship-${design.id}`;
    const model = MANUFACTURING_RECIPES[`recipe-ship-${design.hullId}`];
    HULL_DEFINITIONS[design.id] = hull;
    RESOURCE_REGISTRY[hull.resourceId] = { ...RESOURCE_REGISTRY[HULL_DEFINITIONS[design.hullId].resourceId], id: hull.resourceId, name: design.name, description: hull.description };
    MANUFACTURING_RECIPES[recipeId] = { ...model, id: recipeId, name: design.name, description: hull.description, inputs: designInputs(state, design.hullId, design.traits), outputs: { [hull.resourceId]: 1 } };
    SHIP_RESOURCE_IDS.push(hull.resourceId);
    RECIPE_ORDER.push(recipeId);
    prices[hull.resourceId] = designPrice(state, design.hullId, design.traits);
  }
  return { ...state, systems: { ...state.systems, market: { ...state.systems.market, prices } } };
}

/** <summary>What keeps a design from being saved, in plain words, or null when it can be.</summary> */
export function designBlocker(state: GameState, name: string, hullId: string, traits: readonly DesignTrait[]): string | null {
  if (!rankOpens(state, 'designs')) return 'Needs Industrialist rank 4';
  if (designsOf(state).length >= maxDesigns(state)) return `${maxDesigns(state)} ${maxDesigns(state) === 1 ? 'design' : 'designs'} at most`;
  if (!(DESIGN_HULLS as readonly string[]).includes(hullId)) return 'Pick a hull';
  if (new Set(traits).size !== traits.length || traits.length < DESIGN_TRAITS) return `Pick ${DESIGN_TRAITS} traits`;
  if (traits.length > traitSlots(state)) return `${traitSlots(state)} traits at most`;
  const clean = name.trim();
  if (clean.length < 2) return 'Give it a name';
  return Object.values(HULL_DEFINITIONS).some(hull => hull.name.toLowerCase() === clean.toLowerCase()) ? 'That name is taken' : null;
}

/** <summary>Saves a new ship design, which can then be built, flown and sold.</summary> */
export function createDesign(state: GameState, name: string, hullId: string, traits: readonly DesignTrait[]): GameState | null {
  if (designBlocker(state, name, hullId, traits)) return null;
  const number = (pathsOf(state).designsMade ?? 0) + 1;
  const design: ShipDesign = { id: `design-${number}`, name: name.trim().slice(0, 24), hullId, traits: [...traits], createdAt: state.lastUpdatedAt, sold: 0 };
  return syncDesigns(withPaths(state, { designs: [...designsOf(state), design], designsMade: number }));
}

/** <summary>True when nothing of a design is in use, so it can be removed: no ship flying, none in stock and none being built.</summary> */
export function canRemoveDesign(state: GameState, designId: string): boolean {
  return (state.resources[`ship-${designId}`] ?? 0) < 1
    && !Object.values(state.systems.fleet.ships).some(ship => ship.shipDefinitionId === designId)
    && !state.systems.manufacturing.queue.some(job => job.recipeId === `recipe-ship-${designId}`);
}

/** <summary>Removes a design that is not in use.</summary> */
export function removeDesign(state: GameState, designId: string): GameState | null {
  if (!designsOf(state).some(design => design.id === designId) || !canRemoveDesign(state, designId)) return null;
  return syncDesigns(withPaths(state, { designs: designsOf(state).filter(design => design.id !== designId) }));
}

/** <summary>Counts ships of the corporation's own design sold on a market.</summary> */
export function countDesignSales(state: GameState, resourceId: string, units: number): GameState {
  if (!resourceId.startsWith('ship-design-') || units <= 0) return state;
  const designId = resourceId.slice('ship-'.length);
  return countPath(withPaths(state, { designs: designsOf(state).map(design => design.id === designId ? { ...design, sold: design.sold + units } : design) }), 'designsSold', units);
}
