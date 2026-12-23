import type { GameState } from '@/types/game.types';
import { POST_TIERS, postTier } from '@/game/systems/factions/posts';
import type { StarSystem } from '@/types/galaxy.types';
import { ORE_BELTS } from '@/game/systems/mining/mining.config';
import { RESOURCE_REGISTRY } from '@/game/resources/resourceRegistry';
import { lotUnits } from '@/game/systems/market/stationGoods';

/** <summary>A kind of work the corporation has going on in a system.</summary> */
export type OperationKind = 'hq' | 'production' | 'mining' | 'trade' | 'goods' | 'combat' | 'outpost' | 'fleet';

/** <summary>The order operation kinds are listed and drawn in.</summary> */
export const OPERATION_ORDER: readonly OperationKind[] = ['hq', 'production', 'mining', 'trade', 'goods', 'combat', 'outpost', 'fleet'];

/** <summary>Plain names for each operation kind.</summary> */
export const OPERATION_LABEL: Record<OperationKind, string> = {
  hq: 'HQ',
  production: 'Production',
  mining: 'Mining',
  trade: 'Trade',
  goods: 'Goods waiting',
  combat: 'Combat',
  outpost: 'Outpost',
  fleet: 'Fleet parked',
};

/** <summary>One operation in a system: its kind and a plain description.</summary> */
export interface OperationEntry {
  kind: OperationKind;
  text: string;
}

/** <summary>Everything the corporation is doing in one system: the kinds, in drawing order, and one entry per operation in the same order.</summary> */
export interface SystemOperations {
  kinds: OperationKind[];
  entries: OperationEntry[];
}

function plural(count: number, word: string, many = `${word}s`): string {
  return `${count} ${count === 1 ? word : many}`;
}

/**
 * <summary>The systems where the corporation has operations: HQ and its industry, mining wings at work, trade route ends, goods waiting to be collected, fleets fighting or parked, and outposts. Every operation stays on its system until it ends: a mining system stays marked while its fleet hauls ore to HQ, a fleet on patrol or raid marks the system it is heading to, trade routes mark both ends while switched on, and production shows at HQ while anything is queued. A fleet waiting between trade runs is not counted as parked.</summary>
 * <param name="systems">Every system in the galaxy, used to name the other end of a trade route.</param>
 * <returns>Operations keyed by system id; systems with none are absent.</returns>
 */
export function selectSystemOperations(state: GameState, systems: StarSystem[]): Map<string, SystemOperations> {
  const names = new Map(systems.map(system => [system.id, system.name]));
  const found = new Map<string, Map<OperationKind, string[]>>();
  const add = (systemId: string | null | undefined, kind: OperationKind, line: string) => {
    if (!systemId) return;
    const kinds = found.get(systemId) ?? new Map<OperationKind, string[]>();
    kinds.set(kind, [...(kinds.get(kind) ?? []), line]);
    found.set(systemId, kinds);
  };

  const hqSystemId = state.systems.factions.homeStationSystemId;
  if (hqSystemId) {
    add(hqSystemId, 'hq', 'Ore is offloaded and stored here');
    const jobs = state.systems.manufacturing.queue?.length ?? 0;
    const batches = state.systems.reprocessing.queue?.length ?? 0;
    if (jobs > 0) add(hqSystemId, 'production', `Factory: ${plural(jobs, 'job')} queued`);
    if (batches > 0) add(hqSystemId, 'production', `Refinery: ${plural(batches, 'batch', 'batches')} queued`);
  }

  const { fleets, ships } = state.systems.fleet;
  const tradingFleets = new Set((state.systems.fleet.tradeRoutes ?? []).filter(route => route.enabled).map(route => route.fleetId));
  for (const fleet of Object.values(fleets)) {
    if (fleet.shipIds.length === 0 || fleet.awayUntil) continue;
    const away = fleet.miningOriginSystemId ?? null;
    if (fleet.fleetOrder && !away && !fleet.combatOrder) continue;
    const miningSystemId = away ?? fleet.currentSystemId;
    const belts = new Map<string, number>();
    for (const shipId of fleet.shipIds) {
      const ship = ships[shipId];
      if (!ship?.assignedBeltId) continue;
      const working = away ? true : ship.activity === 'mining' && ship.systemId === fleet.currentSystemId;
      if (working) belts.set(ship.assignedBeltId, (belts.get(ship.assignedBeltId) ?? 0) + 1);
    }
    const hauling = !!away && (fleet.currentSystemId !== away || !!fleet.fleetOrder);
    for (const [beltId, count] of belts) {
      const belt = ORE_BELTS[beltId]?.name ?? beltId;
      add(miningSystemId, 'mining', hauling
        ? `${fleet.name}: hauling ore to HQ, then back to ${belt}`
        : `${fleet.name}: ${plural(count, 'ship')} on ${belt}`);
    }
    if (fleet.fleetOrder) {
      if (fleet.combatOrder && !away) {
        const target = fleet.fleetOrder.destinationSystemId;
        add(target, 'combat', `${fleet.name}: on the way to ${fleet.combatOrder.type} here`);
      }
      continue;
    }
    if (fleet.combatOrder) {
      add(fleet.currentSystemId, 'combat', `${fleet.name}: ${fleet.combatOrder.type === 'raid' ? 'raiding hostiles' : fleet.combatOrder.type === 'assault' ? 'assaulting the stronghold' : 'on patrol'}`);
    }
    const workingHere = belts.size > 0 && miningSystemId === fleet.currentSystemId;
    if (!workingHere && !fleet.combatOrder && !tradingFleets.has(fleet.id)) {
      add(fleet.currentSystemId, 'fleet', `${fleet.name}: ${hauling ? 'unloading at HQ' : 'parked'}`);
    }
  }

  for (const route of state.systems.fleet.tradeRoutes ?? []) {
    if (!route.enabled) continue;
    const good = RESOURCE_REGISTRY[route.resourceId]?.name ?? route.resourceId;
    const from = names.get(route.fromSystemId) ?? route.fromSystemId;
    const to = names.get(route.toSystemId) ?? route.toSystemId;
    add(route.fromSystemId, 'trade', route.pickFromPost ? `${route.name}: loads stored ${good} here for ${to}` : `${route.name}: buys ${good} here for ${to}`);
    add(route.toSystemId, 'trade', route.dropAtPost
      ? `${route.name}: stores ${good} here from ${from}`
      : route.mode === 'import' ? `${route.name}: brings ${good} home from ${from}` : `${route.name}: sells ${good} here from ${from}`);
  }

  for (const [systemId, lots] of Object.entries(state.systems.market.stationGoods ?? {})) {
    const names = Object.keys(lots).map(id => RESOURCE_REGISTRY[id]?.name ?? id);
    if (names.length > 0) add(systemId, 'goods', `${Math.floor(lotUnits(lots)).toLocaleString()} units waiting: ${names.join(', ')}`);
  }

  for (const outpost of Object.values(state.systems.factions.outposts ?? {})) {
    add(outpost.systemId, 'outpost', outpost.damagedAt ? `${outpost.name}: damaged by raiders, needs repair` : `${outpost.name}: ${POST_TIERS[postTier(outpost)].name}, working`);
  }

  const result = new Map<string, SystemOperations>();
  for (const [systemId, kinds] of found) {
    const ordered = OPERATION_ORDER.filter(kind => kinds.has(kind));
    result.set(systemId, {
      kinds: ordered,
      entries: ordered.flatMap(kind => (kinds.get(kind) ?? []).map(text => ({ kind, text }))),
    });
  }
  return result;
}
