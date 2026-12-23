import type { FleetWing, GameState, PilotInstance, PlayerFleet, ShipInstance, TradeRoute } from '@/types/game.types';
import type { StarSystem } from '@/types/galaxy.types';
import type { IskSource, WorthParts } from '@/types/history.types';
import { historyOf } from '@/game/history/ledger';
import { amountsIn, iskIn, stretchesIn, windowBefore, worthTotal, type TimeWindow } from '@/game/history/window';
import { chartedName, isCharted } from '@/game/galaxy/charted';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { RESOURCE_REGISTRY } from '@/game/resources/resourceRegistry';
import { selectFleetSummaries, type FleetSummary } from '@/game/selectors/fleets';
import { hqPricer, netWorthParts } from '@/game/selectors/hq';
import { hangarSystemId } from '@/game/systems/market/stationGoods';
import { HULL_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { factoryLines } from '@/game/systems/manufacturing/manufacturing.logic';
import { MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';
import { hoursOf } from '@/ui/features/hq/model/format';
import { DEFAULT_CHOICES, type HqChoices } from '@/ui/features/hq/model/types';

const DAY_MS = 24 * 3_600_000;
/** <summary>The shortest period HQ shows, in milliseconds.</summary> */
export const SHORTEST_MS = 5 * 60_000;

/** <summary>What one HQ page is drawn from: the game now, the period looked at, and everything worked out from them, each worked out at most once.</summary> */
export class HqEnv {
  readonly now: number;
  private readonly memo = new Map<string, unknown>();

  constructor(readonly state: GameState, readonly window: TimeWindow, readonly choices: HqChoices = DEFAULT_CHOICES) {
    this.now = state.lastUpdatedAt;
  }

  /** <summary>The result of a calculation, kept for the life of this page.</summary> */
  once<T>(key: string, make: () => T): T {
    if (!this.memo.has(key)) this.memo.set(key, make());
    return this.memo.get(key) as T;
  }

  get history() { return this.once('history', () => historyOf(this.state)); }
  get length(): number { return Math.max(60_000, this.window.to - this.window.from); }
  get hours(): number { return hoursOf(this.length); }
  get before(): TimeWindow | null { return this.once('before', () => windowBefore(this.state, this.window)); }
  /** <summary>The last seven days, or as much of them as is on record.</summary> */
  get week(): TimeWindow { return { from: Math.min(this.now - SHORTEST_MS, Math.max(this.history.startedAt, this.now - 7 * DAY_MS)), to: this.now }; }

  /** <summary>Marks by source in the period.</summary> */
  get io(): Partial<Record<IskSource, number>> { return this.once('io', () => iskIn(this.state, this.window)); }
  get ioBefore(): Partial<Record<IskSource, number>> | null { return this.once('ioBefore', () => this.before && iskIn(this.state, this.before)); }
  /** <summary>Amounts by fleet, route, good and so on in the period.</summary> */
  get by(): Record<string, number> { return this.once('by', () => amountsIn(this.state, this.window)); }
  get byBefore(): Record<string, number> | null { return this.once('byBefore', () => this.before && amountsIn(this.state, this.before)); }
  get byWeek(): Record<string, number> { return this.once('byWeek', () => amountsIn(this.state, this.week)); }

  get worth(): WorthParts { return this.once('worth', () => netWorthParts(this.state)); }
  get netWorth(): number { return worthTotal(this.worth); }
  get priceAtHq(): (resourceId: string) => number { return this.once('price', () => hqPricer(this.state)); }

  get systems(): StarSystem[] { return generateGalaxy(this.state.galaxy.seed); }
  get systemsById(): ReadonlyMap<string, StarSystem> { return this.once('systems', () => new Map(this.systems.map(system => [system.id, system]))); }
  get homeId(): string { return hangarSystemId(this.state); }
  system(id: string): StarSystem | undefined { return this.systemsById.get(id); }
  charted(id: string): boolean { return isCharted(this.state.galaxy, id); }
  /** <summary>A system's name, or a placeholder while it is uncharted.</summary> */
  readonly place = (id: string): string => {
    const system = this.systemsById.get(id);
    return system ? chartedName(this.state.galaxy, system) : 'Unknown';
  };

  good(id: string): string { return RESOURCE_REGISTRY[id]?.name ?? id; }

  get fleets(): PlayerFleet[] { return Object.values(this.state.systems.fleet.fleets); }
  get ships(): ShipInstance[] { return Object.values(this.state.systems.fleet.ships); }
  get pilots(): PilotInstance[] { return Object.values(this.state.systems.fleet.pilots ?? {}); }
  get routes(): TradeRoute[] { return this.state.systems.fleet.tradeRoutes ?? []; }
  fleet(id: string): PlayerFleet | undefined { return this.state.systems.fleet.fleets[id]; }
  ship(id: string): ShipInstance | undefined { return this.state.systems.fleet.ships[id]; }
  pilot(id: string | null | undefined): PilotInstance | undefined { return id ? this.state.systems.fleet.pilots?.[id] : undefined; }
  get summaries(): ReadonlyMap<string, FleetSummary> { return this.once('summaries', () => new Map(selectFleetSummaries(this.state).map(summary => [summary.id, summary]))); }
  shipsOf(ids: readonly string[]): ShipInstance[] { return ids.flatMap(id => this.ship(id) ?? []); }
  wingOf(fleetId: string, wingId: string): FleetWing | undefined { return this.fleet(fleetId)?.wings?.find(wing => wing.id === wingId); }
  wingOfShip(ship: ShipInstance): FleetWing | undefined { return ship.fleetId ? this.fleet(ship.fleetId)?.wings?.find(wing => wing.shipIds.includes(ship.id)) : undefined; }

  /** <summary>What a ship and its modules would sell for.</summary> */
  shipWorth(ship: ShipInstance): number {
    const hull = HULL_DEFINITIONS[ship.shipDefinitionId];
    return (hull ? this.priceAtHq(hull.resourceId) : 0) + [...ship.fittedModules.high, ...ship.fittedModules.mid, ...ship.fittedModules.low].reduce((sum, id) => sum + this.priceAtHq(id), 0);
  }

  /** <summary>Names ships that have none of their own by hull and number, such as "Vagrant 2".</summary> */
  get shipNames(): ReadonlyMap<string, string> {
    return this.once('shipNames', () => {
      const used = new Map<string, number>();
      return new Map(this.ships.map(ship => {
        const hull = HULL_DEFINITIONS[ship.shipDefinitionId]?.name ?? 'Ship';
        if (ship.customName) return [ship.id, ship.customName];
        const number = (used.get(hull) ?? 0) + 1;
        used.set(hull, number);
        return [ship.id, `${hull} ${number}`];
      }));
    });
  }

  /** <summary>How much of a stretch of time has fleet and factory time on record, in milliseconds.</summary>
   * <param name="since">When the thing measured came to exist.</param> */
  timedMs(window: TimeWindow, since = 0): number {
    const first = stretchesIn(this.state, window, true)[0];
    const from = Math.max(first?.at ?? window.from, this.history.timedAt ?? this.now, since);
    return Math.max(0, Math.min(window.to, this.now) - from);
  }

  /** <summary>Units of each good that production used per hour over the last day, worked out from what it made.</summary> */
  get usedPerHour(): Record<string, number> {
    return this.once('used', () => {
      const day = { from: Math.max(this.history.startedAt, this.now - DAY_MS), to: this.now };
      const hours = hoursOf(day.to - day.from);
      const used: Record<string, number> = {};
      for (const [key, units] of Object.entries(amountsIn(this.state, day))) {
        if (key.startsWith('u:')) used[key.slice(2)] = (used[key.slice(2)] ?? 0) + units / hours;
        if (!key.startsWith('m:')) continue;
        const good = key.slice(2);
        const recipe = Object.values(MANUFACTURING_RECIPES).find(item => (item.outputs[good] ?? 0) > 0);
        if (!recipe) continue;
        for (const [input, amount] of Object.entries(recipe.inputs)) used[input] = (used[input] ?? 0) + (amount * units) / recipe.outputs[good] / hours;
      }
      return used;
    });
  }

  get lines() { return this.once('lines', () => factoryLines(this.state)); }
}
