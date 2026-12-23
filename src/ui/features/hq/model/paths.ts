import type { ShipInstance } from '@/types/game.types';
import type { HqEnv } from '@/ui/features/hq/model/env';
import type { HqLink, HqPath } from '@/ui/features/hq/model/types';

/** <summary>The kind of page a step of a path opens, and what it is about.</summary> */
export function splitToken(token: string): { kind: string; id: string } {
  const at = token.indexOf(':');
  return at < 0 ? { kind: token, id: '' } : { kind: token.slice(0, at), id: token.slice(at + 1) };
}

/** <summary>Where each thing has its page in HQ.</summary> */
export const GO = {
  fleet: (id: string): HqPath => ['fleets', `fleet:${id}`],
  wing: (fleetId: string, wingId: string): HqPath => ['fleets', `fleet:${fleetId}`, `wing:${wingId}`],
  ship: (env: HqEnv, ship: ShipInstance): HqPath => {
    const wing = env.wingOfShip(ship);
    return ship.fleetId && wing ? [...GO.wing(ship.fleetId, wing.id), `ship:${ship.id}`] : ship.fleetId ? [...GO.fleet(ship.fleetId), `ship:${ship.id}`] : ['ships', `ship:${ship.id}`];
  },
  pilot: (id: string): HqPath => ['pilots', `pilot:${id}`],
  route: (id: string): HqPath => ['trade', `route:${id}`],
  run: (routeId: string, runId: string): HqPath => ['trade', `route:${routeId}`, `run:${runId}`],
  source: (id: string): HqPath => ['money', `source:${id}`],
  station: (systemId: string): HqPath => ['stations', `station:${systemId}`],
  region: (index: number): HqPath => ['territory', `region:${index}`],
  system: (env: HqEnv, id: string): HqPath => {
    const region = env.system(id)?.regionIndex;
    return region === undefined ? ['systems'] : [...GO.region(region), `system:${id}`];
  },
  place: (id: string): HqPath => ['assets', `place:${id}`],
  type: (name: string): HqPath => ['assets', `type:${name}`],
  item: (id: string): HqPath => ['assets', `item:${id}`],
  line: (id: string): HqPath => ['industry', `line:${id}`],
  rank: (focus: string): HqPath => ['progress', `rank:${focus}`],
} as const;

/** <summary>The link that opens a system on the galaxy map.</summary> */
export const onMap = (systemId: string): HqLink => ({ label: 'Show on map', to: { panel: 'starmap', entity: 'system', id: systemId } });
/** <summary>The link that opens a fleet where it can be given orders.</summary> */
export const inCommand = (fleetId: string): HqLink => ({ label: 'Open in Command', to: { panel: 'fleet', entity: 'fleet', id: fleetId } });
