import { payIsk } from '@/game/history/ledger';
import type { GameState, PlayerFleet } from '@/types/game.types';
import type { StarSystem } from '@/types/galaxy.types';
import type { PathNews } from '@/types/paths.types';
import { homeConstellationIds, isCharted } from '@/game/galaxy/charted';
import { systemDistance } from '@/game/galaxy/galaxy.gen';
import { regionMap, systemOf, systemsWithin } from '@/game/paths/places';
import { countPath, pathsOf, rankOpens, withPaths } from '@/game/paths/ranks';
import { CHART_XP, earnXp } from '@/game/tree/build';
import { treeValue } from '@/game/tree/effects';

/** <summary>What a sold star chart pays for each system on it, by security.</summary> */
export const CHART_PRICE: Readonly<Record<StarSystem['security'], number>> = { highsec: 2_000, lowsec: 4_000, nullsec: 6_000 };

/** <summary>What selling a chart multiplies NPC trade in the constellation by.</summary> */
export const SOLD_NPC_TRADE = 1.5;

/** <summary>What keeping a chart multiplies NPC trade in the constellation by.</summary> */
export const KEPT_NPC_TRADE = 0.5;

/** <summary>Signals a kept chart adds to every system of the constellation in each cycle.</summary> */
export const KEPT_EXTRA_SIGNALS = 1;

/** <summary>Signals a kept chart adds to each system in each cycle, with the corporation's skills.</summary> */
export function keptSignals(state: Pick<GameState, 'paths'>): number {
  return KEPT_EXTRA_SIGNALS + treeValue(state, 'keptSignals');
}

/** <summary>One constellation as a star chart: its systems, how many are charted and what it would sell for.</summary> */
export interface StarChart {
  key: string;
  name: string;
  regionIndex: number;
  systems: readonly StarSystem[];
  charted: number;
  price: number;
  fate: 'sold' | 'kept' | null;
}

const lists = new WeakMap<object, ReadonlyMap<string, readonly StarSystem[]>>();

/** <summary>The constellation a system belongs to, as a chart key.</summary> */
export function chartKey(system: Pick<StarSystem, 'regionIndex' | 'constellationIndex'>): string {
  return `${system.regionIndex}:${system.constellationIndex}`;
}

function constellations(seed: number): ReadonlyMap<string, readonly StarSystem[]> {
  const regions = regionMap(seed);
  let map = lists.get(regions);
  if (!map) {
    const built = new Map<string, StarSystem[]>();
    for (const systems of regions.values()) {
      for (const system of systems) {
        if (system.constellationIndex < 0) continue;
        const list = built.get(chartKey(system));
        if (list) list.push(system);
        else built.set(chartKey(system), [system]);
      }
    }
    lists.set(regions, map = built);
  }
  return map;
}

const labels = new WeakMap<readonly StarSystem[], Pick<StarChart, 'name' | 'regionIndex' | 'price'>>();
const visitedCounts = new WeakMap<object, Map<string, number>>();

function labelOf(systems: readonly StarSystem[]): Pick<StarChart, 'name' | 'regionIndex' | 'price'> {
  let label = labels.get(systems);
  if (!label) {
    const lead = systems.reduce((best, system) => system.name < best.name ? system : best, systems[0]);
    label = { name: `${lead.name} constellation`, regionIndex: lead.regionIndex, price: systems.reduce((sum, system) => sum + CHART_PRICE[system.security], 0) };
    labels.set(systems, label);
  }
  return label;
}

function chartedCount(state: GameState, key: string, systems: readonly StarSystem[]): number {
  const { visitedSystems, currentSystemId } = state.galaxy;
  let counts = visitedCounts.get(visitedSystems);
  if (!counts) visitedCounts.set(visitedSystems, counts = new Map());
  let count = counts.get(key);
  if (count === undefined) counts.set(key, count = systems.filter(system => visitedSystems[system.id]).length);
  return visitedSystems[currentSystemId] || !systems.some(system => system.id === currentSystemId) ? count : count + 1;
}

/** <summary>The star chart of one constellation, or null for none by that key.</summary> */
export function starChart(state: GameState, key: string): StarChart | null {
  const systems = constellations(state.galaxy.seed).get(key);
  if (!systems) return null;
  const { name, regionIndex, price } = labelOf(systems);
  return {
    key,
    name,
    regionIndex,
    systems,
    charted: chartedCount(state, key, systems),
    price: Math.round(price * (1 + treeValue(state, 'chartPrice'))),
    fate: pathsOf(state).charts?.[key] ?? null,
  };
}

/** <summary>The uncharted systems skills chart along with newly reached ones: the nearest, one jump away.</summary> */
export function nearestUncharted(state: GameState, reached: readonly string[]): string[] {
  const each = treeValue(state, 'chartNear');
  if (each === 0) return [];
  const found = new Set<string>();
  for (const id of reached) {
    const from = systemOf(state.galaxy.seed, id);
    if (!from) continue;
    systemsWithin(state.galaxy.seed, id, 1)
      .filter(system => system.id !== id && !reached.includes(system.id) && !found.has(system.id) && !state.galaxy.visitedSystems[system.id])
      .sort((a, b) => systemDistance(from, a) - systemDistance(from, b))
      .slice(0, each)
      .forEach(system => found.add(system.id));
  }
  return [...found];
}

/** <summary>True once every system of a system's constellation is charted.</summary> */
export function chartIsFull(state: GameState, system: StarSystem): boolean {
  const chart = system.constellationIndex < 0 ? null : starChart(state, chartKey(system));
  return !!chart && chart.charted === chart.systems.length;
}

const progress = new WeakMap<object, readonly string[]>();

function begunKeys(state: GameState): readonly string[] {
  const visited = state.galaxy.visitedSystems;
  let keys = progress.get(visited);
  if (!keys) {
    const found = new Set<string>();
    for (const id of Object.keys(visited)) {
      const system = visited[id] ? systemOf(state.galaxy.seed, id) : undefined;
      if (system && system.constellationIndex >= 0) found.add(chartKey(system));
    }
    const home = systemOf(state.galaxy.seed, homeConstellationIds(state.galaxy.seed)[0]);
    if (home && constellations(state.galaxy.seed).get(chartKey(home))?.every(system => system.security === 'highsec')) found.delete(chartKey(home));
    progress.set(visited, keys = [...found]);
  }
  return keys;
}

/** <summary>Every constellation with at least one charted system, the most complete first. The one the corporation was founded in counts only if it has more than its public high-security systems.</summary> */
export function starCharts(state: GameState): StarChart[] {
  return begunKeys(state)
    .map(key => starChart(state, key)!)
    .sort((a, b) => b.charted / b.systems.length - a.charted / a.systems.length || a.systems.length - b.systems.length);
}

/** <summary>Star charts that are complete and neither sold nor kept yet.</summary> */
export function finishedCharts(state: GameState): StarChart[] {
  return rankOpens(state, 'charts') ? starCharts(state).filter(chart => !chart.fate && chart.charted === chart.systems.length) : [];
}

/** <summary>What became of the chart of a system's constellation: sold, kept or neither.</summary> */
export function chartFate(state: GameState, system: StarSystem | undefined): 'sold' | 'kept' | null {
  const charts = state.paths?.charts;
  return charts && system ? charts[chartKey(system)] ?? null : null;
}

/** <summary>Sells or keeps a finished star chart. Selling pays at once and brings NPC traders; keeping it adds signals and halves NPC trade there.</summary>
 * <returns>The new state, or null when the chart is not finished or already settled.</returns>
 */
export function settleChart(state: GameState, key: string, fate: 'sold' | 'kept'): GameState | null {
  const chart = finishedCharts(state).find(entry => entry.key === key);
  if (!chart) return null;
  const paid = fate === 'sold' ? payIsk(state, 'exploration', chart.price) : state;
  return earnXp(countPath(withPaths(paid, { charts: { ...pathsOf(state).charts, [key]: fate } }), 'chartsDone'), 'explorer', CHART_XP * chart.systems.length);
}

/** <summary>Sends a fleet to chart what is left of a constellation. It flies from system to system until the chart is finished or it gets another order.</summary>
 * <returns>The new state, or null when the fleet is busy or the chart is finished.</returns>
 */
export function sendToChart(state: GameState, fleetId: string, key: string): GameState | null {
  const fleet = state.systems.fleet.fleets[fleetId];
  const chart = starChart(state, key);
  if (!fleet || !chart || chart.charted === chart.systems.length || fleet.awayUntil || fleet.freight || fleet.shipIds.length === 0 || !rankOpens(state, 'charts')) return null;
  if ((state.systems.fleet.tradeRoutes ?? []).some(route => route.fleetId === fleetId)) return null;
  const charting: PlayerFleet = { ...fleet, chartingKey: key, combatOrder: null, isScanning: false, surveyAnchorId: undefined, joinFleetId: null };
  return { ...state, systems: { ...state.systems, fleet: { ...state.systems.fleet, fleets: { ...state.systems.fleet.fleets, [fleetId]: charting } } } };
}

/** <summary>The nearest system a charting fleet has yet to visit, or null when its constellation is done.</summary> */
export function nextChartStop(state: GameState, fleet: PlayerFleet, hops: ReadonlyMap<string, number>): string | null {
  const chart = fleet.chartingKey ? starChart(state, fleet.chartingKey) : null;
  let best: string | null = null;
  let bestHops = Infinity;
  for (const system of chart?.systems ?? []) {
    if (isCharted(state.galaxy, system.id)) continue;
    const away = hops.get(system.id);
    if (away === undefined || away >= bestHops) continue;
    best = system.id;
    bestHops = away;
  }
  return best;
}

/** <summary>Tells once of each star chart that is finished.</summary> */
export function tickCharts(state: GameState, nowMs: number): { state: GameState; news: PathNews[] } {
  if (!rankOpens(state, 'charts')) return { state, news: [] };
  const told = pathsOf(state).chartsTold ?? {};
  const fresh = finishedCharts(state).filter(chart => !told[chart.key]);
  if (fresh.length === 0) return { state, news: [] };
  return {
    state: withPaths(state, { chartsTold: { ...told, ...Object.fromEntries(fresh.map(chart => [chart.key, true])) } }),
    news: fresh.map(chart => ({ title: `Chart finished: ${chart.name}`, body: `All ${chart.systems.length} systems are charted. Sell it or keep it.`, at: nowMs, tone: 'good' as const, toast: true })),
  };
}
