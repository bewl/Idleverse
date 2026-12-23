import type { GameState, PlayerFleet } from '@/types/game.types';
import type { SystemSecurity } from '@/types/galaxy.types';
import { ORE_BELTS } from '@/game/systems/mining/mining.config';
import { getSystemById } from '@/game/galaxy/galaxy.gen';
import { beltRespawnAtIn } from '@/game/systems/mining/beltKeys';
import { getFleetMiningResourceRates } from '@/game/hooks/useResourceRates';
import { selectFleetSummaries, type FleetSummary } from '@/game/selectors/fleets';
import { sumRates, withOnlyShips } from '@/game/selectors/system';

/** <summary>One belt a fleet is mining.</summary> */
export interface MinedBelt {
  beltId: string;
  name: string;
  security: SystemSecurity;
  resourceIds: string[];
  shipCount: number;
  wingNames: string[];
  /** <summary>Ore per second the fleet's ships pull from this belt.</summary> */
  rate: number;
  /** <summary>When a mined-out belt grows back, in epoch milliseconds, or null while it has ore.</summary> */
  respawnAt: number | null;
}

/** <summary>A fleet with ships on a belt, and what each belt gives it.</summary> */
export interface MiningFleet {
  summary: FleetSummary;
  systemName: string;
  security: SystemSecurity;
  minerCount: number;
  /** <summary>Ore per second from all of the fleet's belts.</summary> */
  rate: number;
  belts: MinedBelt[];
}

/** <summary>One ore coming in, across every fleet.</summary> */
export interface MinedOre {
  resourceId: string;
  rate: number;
  stock: number;
}

export interface MiningOverview {
  fleets: MiningFleet[];
  ores: MinedOre[];
  rate: number;
}

function rateOf(state: GameState, shipIds: ReadonlySet<string>): number {
  return sumRates(getFleetMiningResourceRates(withOnlyShips(state, id => shipIds.has(id))));
}

function minedBelts(state: GameState, fleet: PlayerFleet, minerIds: string[]): MinedBelt[] {
  const { ships } = state.systems.fleet;
  const beltIds = [...new Set(minerIds.map(id => ships[id].assignedBeltId))].filter((id): id is string => !!id && !!ORE_BELTS[id]);
  return beltIds.map(beltId => {
    const def = ORE_BELTS[beltId];
    const onBelt = new Set(minerIds.filter(id => ships[id].assignedBeltId === beltId));
    const respawnAt = beltRespawnAtIn(state, fleet.currentSystemId, beltId);
    return {
      beltId,
      name: def.name,
      security: def.securityTier,
      resourceIds: def.outputs.map(output => output.resourceId),
      shipCount: onBelt.size,
      wingNames: (fleet.wings ?? []).filter(wing => wing.shipIds.some(id => onBelt.has(id))).map(wing => wing.name),
      rate: rateOf(state, onBelt),
      respawnAt: respawnAt > state.lastUpdatedAt ? respawnAt : null,
    };
  });
}

/** <summary>Every fleet that has ships on a belt, busiest first, with the ores coming in and their stock at HQ.</summary> */
export function selectMiningOverview(state: GameState): MiningOverview {
  const { fleets: allFleets, ships } = state.systems.fleet;
  const fleets = selectFleetSummaries(state).flatMap(summary => {
    const fleet = allFleets[summary.id];
    const minerIds = fleet.shipIds.filter(id => ships[id]?.activity === 'mining' && !!ships[id].assignedBeltId);
    if (minerIds.length === 0) return [];
    const system = getSystemById(state.galaxy.seed, fleet.currentSystemId);
    return [{
      summary,
      systemName: system.name,
      security: system.security,
      minerCount: minerIds.length,
      rate: rateOf(state, new Set(minerIds)),
      belts: minedBelts(state, fleet, minerIds),
    }];
  });
  const rates = getFleetMiningResourceRates(state);
  const ores = Object.entries(rates)
    .filter(([, rate]) => rate > 0)
    .map(([resourceId, rate]) => ({ resourceId, rate, stock: state.resources[resourceId] ?? 0 }))
    .sort((left, right) => right.rate - left.rate);
  return { fleets: fleets.sort((left, right) => right.rate - left.rate), ores, rate: sumRates(rates) };
}
