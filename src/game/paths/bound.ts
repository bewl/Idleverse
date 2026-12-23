import type { GameState } from '@/types/game.types';
import { LAW_STEP, hasStep } from '@/game/paths/charter.rules';
import { promisedUnits } from '@/game/paths/contract.rules';
import { pathsOf, withPaths } from '@/game/paths/ranks';
import { MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';

function boundOf(state: GameState): Readonly<Record<string, number>> {
  return pathsOf(state).bound ?? {};
}

function withBound(state: GameState, change: Readonly<Record<string, number>>): GameState {
  const bound = { ...boundOf(state) };
  for (const [id, amount] of Object.entries(change)) {
    bound[id] = Math.max(0, (bound[id] ?? 0) + amount);
    if (bound[id] < 1e-6) delete bound[id];
  }
  return withPaths(state, { bound });
}

/** <summary>True in systems under the Company region law, where ore can only be used.</summary> */
export function isCompanyRegion(state: GameState, systemId: string): boolean {
  return hasStep(state, systemId, 'forge', LAW_STEP);
}

/** <summary>Marks ore dug under the Company region law as only for use.</summary>
 * <param name="oreByFleet">Ore dug in one tick, by fleet and good.</param>
 */
export function bindOre(state: GameState, oreByFleet: Readonly<Record<string, Readonly<Record<string, number>>>>): GameState {
  if (!state.paths?.charters?.length) return state;
  let s = state;
  for (const [fleetId, ore] of Object.entries(oreByFleet)) {
    const fleet = state.systems.fleet.fleets[fleetId];
    if (fleet && isCompanyRegion(state, fleet.currentSystemId)) s = withBound(s, ore);
  }
  return s;
}

function stillComing(state: GameState, resourceId: string): number {
  let units = 0;
  for (const fleet of Object.values(state.systems.fleet.fleets)) {
    if (!isCompanyRegion(state, fleet.miningOriginSystemId ?? fleet.currentSystemId)) continue;
    units += fleet.cargoHold?.[resourceId] ?? 0;
    for (const wing of fleet.wings ?? []) units += wing.cargoHold?.[resourceId] ?? 0;
  }
  for (const batch of state.systems.reprocessing.queue) if (batch.oreId === resourceId) units += batch.amount;
  for (const job of state.systems.manufacturing.queue) units += (MANUFACTURING_RECIPES[job.recipeId]?.inputs[resourceId] ?? 0) * job.quantity;
  return units;
}

/** <summary>Units of a good at HQ that can only be used, not sold.</summary> */
export function boundUnits(state: GameState, resourceId: string): number {
  const bound = boundOf(state)[resourceId] ?? 0;
  return bound > 0 ? Math.min(state.resources[resourceId] ?? 0, Math.max(0, bound - stillComing(state, resourceId))) : 0;
}

/** <summary>Units of a good that trade fleets are carrying now. They count in the corporation's stock but are not at HQ.</summary> */
export function aboardUnits(state: GameState, resourceId: string): number {
  return (state.systems.fleet.tradeRoutes ?? []).reduce((sum, route) => route.resourceId === resourceId ? sum + route.inTransit : sum, 0);
}

/** <summary>Units of a good at HQ that can be sold: all but the bound ones and those aboard trade fleets.</summary> */
export function sellableUnits(state: GameState, resourceId: string): number {
  return Math.max(0, (state.resources[resourceId] ?? 0) - boundUnits(state, resourceId) - aboardUnits(state, resourceId));
}

/** <summary>Units of a good at HQ free to sell on their own: not bound and not promised to a contract.</summary> */
export function spareUnits(state: GameState, resourceId: string): number {
  return Math.max(0, sellableUnits(state, resourceId) - promisedUnits(state, resourceId));
}

/** <summary>Uses up bound goods first, once a job has turned its inputs into something else.</summary> */
export function spendBound(state: GameState, used: Readonly<Record<string, number>>): GameState {
  const bound = boundOf(state);
  const taken = Object.fromEntries(Object.entries(used).filter(([id]) => (bound[id] ?? 0) > 0).map(([id, amount]) => [id, -amount]));
  return Object.keys(taken).length > 0 ? withBound(state, taken) : state;
}

/** <summary>Carries the mark from refined ore over to its minerals.</summary> */
export function refineBound(state: GameState, oreId: string, amount: number, minerals: Readonly<Record<string, number>>): GameState {
  const share = amount > 0 ? Math.min(1, (boundOf(state)[oreId] ?? 0) / amount) : 0;
  if (share <= 0) return state;
  return withBound(spendBound(state, { [oreId]: amount }), Object.fromEntries(Object.entries(minerals).map(([id, units]) => [id, units * share])));
}

/** <summary>Forgets marks on goods that were lost or handed over, so no more is bound than there is.</summary> */
export function settleBound(state: GameState): GameState {
  const bound = boundOf(state);
  const over = Object.entries(bound).map(([id, units]) => [id, Math.min(0, (state.resources[id] ?? 0) + stillComing(state, id) - units)] as const).filter(([, amount]) => amount < -1e-6);
  return over.length > 0 ? withBound(state, Object.fromEntries(over)) : state;
}
