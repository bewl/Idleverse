import type { HistoryBucket } from '@/types/history.types';
import { FOCUS_DEFINITIONS, FOCUS_IDS, type FocusId } from '@/game/focus/focus.config';
import { pathRank } from '@/game/paths/ranks';
import { regionName } from '@/game/paths/places';
import { RESOURCE_REGISTRY } from '@/game/resources/resourceRegistry';
import { COST_SOURCES, INCOME_SOURCES, incomeOf, type TimeWindow } from '@/game/history/window';
import { ASSET_TYPES, assetPlaces, assetsOf, placeName, typeColor } from '@/ui/features/hq/model/assets';
import { assetsPage, itemPage, materialsPage, movingPage, placePage, typePage, unusedPage } from '@/ui/features/hq/model/assetPages';
import { pilotPage, pilotsPage, licencesPage, trainingPage } from '@/ui/features/hq/model/crew';
import type { HqEnv } from '@/ui/features/hq/model/env';
import { clock, full, plain, signed } from '@/ui/features/hq/model/format';
import { fightsPage, fleetPage, fleetsPage, performancePage, shipName, shipPage, shipsPage, wingPage, wingsPage } from '@/ui/features/hq/model/fleets';
import { blueprintsPage, industryPage, jobsPage, linePage, productionLines } from '@/ui/features/hq/model/industry';
import { amountOf, costsPage, INCOME_INFO, moneyPage, netWorthPage, sourceLabel, sourcePage } from '@/ui/features/hq/model/money';
import { fleetDoing, wingDoing } from '@/ui/features/hq/model/motion';
import { largest, overTime, sum } from '@/ui/features/hq/model/parts';
import { GO, splitToken } from '@/ui/features/hq/model/paths';
import { comingPage, logPage, progressPage, rankPage, recordsPage } from '@/ui/features/hq/model/progress';
import { reportPage } from '@/ui/features/hq/model/report';
import { profitOf } from '@/ui/features/hq/model/runs';
import { charterPage, discoveriesPage, influencePage, postsPage, regionPage, regionStandings, systemPage, systemsPage, territoryPage } from '@/ui/features/hq/model/territory';
import { contractsPage, routePage, routeState, runPage, runsPage, standingPage, stationPage, stationsPage, tradePage } from '@/ui/features/hq/model/trade';
import { HQ_COLOR, type HqColumn, type HqPage, type HqPath } from '@/ui/features/hq/model/types';

/** <summary>One view of a section.</summary> */
export interface HqView {
  id: string;
  label: string;
  /** <summary>True when its figures are for the chosen period.</summary> */
  timed?: boolean;
  page: (env: HqEnv) => HqPage;
}

/** <summary>A section of HQ and its views, the first of which it opens on.</summary> */
export interface HqSection {
  id: string;
  label: string;
  views: readonly HqView[];
}

/** <summary>The sections of HQ after the Overview.</summary> */
export const HQ_SECTIONS: readonly HqSection[] = [
  { id: 'fleets', label: 'Fleets', views: [
    { id: 'fleets', label: 'Right now', page: fleetsPage }, { id: 'performance', label: 'Performance', timed: true, page: performancePage }, { id: 'wings', label: 'Wings', page: wingsPage },
    { id: 'ships', label: 'Ships', page: shipsPage }, { id: 'combat', label: 'Fights', timed: true, page: fightsPage },
  ] },
  { id: 'crew', label: 'Crew', views: [{ id: 'pilots', label: 'Pilots', page: pilotsPage }, { id: 'training', label: 'Training', page: trainingPage }, { id: 'licences', label: 'Licences', page: licencesPage }] },
  { id: 'assets', label: 'Assets', views: [
    { id: 'assets', label: 'Everything', page: assetsPage }, { id: 'moving', label: 'On the way', page: movingPage }, { id: 'unused', label: 'Not in use', page: unusedPage }, { id: 'materials', label: 'Materials', page: materialsPage },
  ] },
  { id: 'territory', label: 'Territory', views: [
    { id: 'territory', label: 'Map', page: territoryPage }, { id: 'influence', label: 'Influence', page: influencePage }, { id: 'systems', label: 'Systems', page: systemsPage },
    { id: 'posts', label: 'Posts', page: postsPage }, { id: 'charter', label: 'Charter', page: charterPage }, { id: 'discoveries', label: 'Discoveries', page: discoveriesPage },
  ] },
  { id: 'trade', label: 'Trade', views: [
    { id: 'trade', label: 'Routes', timed: true, page: tradePage }, { id: 'runs', label: 'Runs', timed: true, page: runsPage }, { id: 'stations', label: 'Stations', timed: true, page: stationsPage },
    { id: 'contracts', label: 'Contracts', timed: true, page: contractsPage }, { id: 'standing', label: 'Standing', page: standingPage },
  ] },
  { id: 'industry', label: 'Industry', views: [{ id: 'industry', label: 'Production', timed: true, page: industryPage }, { id: 'jobs', label: 'Jobs', page: jobsPage }, { id: 'blueprints', label: 'Blueprints', page: blueprintsPage }] },
  { id: 'money', label: 'Money', views: [
    { id: 'money', label: 'In and out', timed: true, page: moneyPage }, { id: 'networth', label: 'Net worth', timed: true, page: netWorthPage }, { id: 'costs', label: 'Costs', timed: true, page: costsPage }, { id: 'report', label: 'Report', timed: true, page: reportPage },
  ] },
  { id: 'progress', label: 'Progress', views: [{ id: 'progress', label: 'Ranks', page: progressPage }, { id: 'coming', label: 'Coming up', page: comingPage }, { id: 'log', label: 'Log', timed: true, page: logPage }, { id: 'records', label: 'Records', page: recordsPage }] },
];

const routeName = (env: HqEnv, id: string): string | undefined => env.routes.find(route => route.id === id)?.name ?? env.history.runs.find(run => run.routeId === id)?.route;

interface Detail {
  timed?: boolean;
  page: (env: HqEnv, id: string) => HqPage | null;
  label: (env: HqEnv, id: string, path: HqPath) => string | undefined;
}

const DETAILS: Readonly<Record<string, Detail>> = {
  fleet: { timed: true, page: fleetPage, label: (env, id) => env.fleet(id)?.name },
  wing: { page: wingPage, label: (env, id) => env.fleets.flatMap(fleet => fleet.wings ?? []).find(wing => wing.id === id)?.name },
  ship: { timed: true, page: shipPage, label: (env, id) => { const ship = env.ship(id); return ship && shipName(env, ship); } },
  pilot: { timed: true, page: pilotPage, label: (env, id) => env.pilot(id)?.name },
  route: { timed: true, page: routePage, label: routeName },
  run: { page: runPage, label: (env, id) => { const run = env.history.runs.find(entry => entry.id === id); return run && `Run of ${clock(run.endedAt, env.now)}`; } },
  source: { timed: true, page: sourcePage, label: (_, id) => sourceLabel(id) },
  station: { timed: true, page: stationPage, label: (env, id) => env.system(id) && `${env.place(id)} station` },
  region: { page: regionPage, label: (env, id) => regionName(env.state.galaxy.seed, Number(id)) },
  system: { page: systemPage, label: (env, id) => env.place(id) },
  place: { page: placePage, label: placeName },
  type: { page: typePage, label: (_, id) => id },
  item: { timed: true, page: itemPage, label: (env, id) => env.good(id) },
  line: { timed: true, page: linePage, label: (env, id) => productionLines(env).find(line => line.id === id)?.name },
  rank: { page: rankPage, label: (_, id) => FOCUS_DEFINITIONS[id as FocusId]?.name },
};

/** <summary>The section a path is in, or null on the Overview.</summary> */
export function sectionOf(path: HqPath): HqSection | null {
  return HQ_SECTIONS.find(section => section.views.some(view => view.id === path[0])) ?? null;
}

/** <summary>True when the figures of a page are for the chosen period.</summary> */
export function isTimed(path: HqPath): boolean {
  if (path.length === 0) return true;
  const { kind } = splitToken(path[path.length - 1]);
  return path.length === 1 ? sectionOf(path)?.views.find(view => view.id === path[0])?.timed ?? false : DETAILS[kind]?.timed ?? false;
}

/** <summary>The name of the page a path opens.</summary> */
export function labelOf(env: HqEnv, path: HqPath): string {
  if (path.length === 0) return 'Overview';
  if (path.length === 1) return sectionOf(path)?.views.find(view => view.id === path[0])?.label ?? 'HQ';
  const { kind, id } = splitToken(path[path.length - 1]);
  return DETAILS[kind]?.label(env, id, path) ?? 'No longer there';
}

/** <summary>The steps from the section down to a page.</summary> */
export function crumbsOf(env: HqEnv, path: HqPath): Array<{ label: string; go: HqPath }> {
  const section = sectionOf(path);
  if (!section) return [];
  const steps = path.map((_, index) => ({ label: labelOf(env, path.slice(0, index + 1)), go: path.slice(0, index + 1) }));
  return [{ label: section.label, go: [section.views[0].id] }, ...steps];
}

/** <summary>The page a path opens. What was sold, disbanded or removed gets a page that says so.</summary> */
export function pageOf(env: HqEnv, path: HqPath): HqPage {
  if (path.length === 1) {
    const view = sectionOf(path)?.views.find(entry => entry.id === path[0]);
    if (view) return view.page(env);
  }
  const { kind, id } = splitToken(path[path.length - 1] ?? '');
  const page = Object.prototype.hasOwnProperty.call(DETAILS, kind) ? DETAILS[kind].page(env, id) : null;
  return page ?? { sub: 'This is no longer there. It was sold, disbanded or removed, or its record is too old.', links: path.length > 1 ? [{ label: `Back to ${labelOf(env, path.slice(0, 1))}`, go: path.slice(0, 1) }] : [] };
}

/** <summary>A row in the list beside a section.</summary> */
export interface BrowseRow {
  id: string;
  label: string;
  value?: string;
  dot?: string;
  depth: 0 | 1 | 2;
  on: boolean;
  go: HqPath;
}

/** <summary>A titled group of rows beside a section.</summary> */
export interface BrowseGroup {
  title: string;
  rows: BrowseRow[];
}

/** <summary>What there is to open in a section, with the branch the player is in unfolded.</summary> */
export function browseOf(env: HqEnv, path: HqPath): BrowseGroup[] {
  const last = path[path.length - 1];
  const has = (token: string) => path.includes(token);
  const row = (go: HqPath, label: string, more: Partial<Pick<BrowseRow, 'value' | 'dot' | 'depth'>> = {}): BrowseRow => ({ id: go.join('/'), label, go, depth: 0, on: last === go[go.length - 1], ...more });
  switch (sectionOf(path)?.id) {
    case 'fleets': {
      const loose = env.ships.filter(ship => !ship.fleetId);
      return [
        { title: 'Fleets', rows: env.fleets.flatMap(fleet => {
          const doing = fleetDoing(env, fleet);
          const wings = has(`fleet:${fleet.id}`) ? fleet.wings ?? [] : [];
          const inWing = new Set(wings.flatMap(wing => wing.shipIds));
          return [
            row(GO.fleet(fleet.id), fleet.name, { dot: doing.color, value: doing.short }),
            ...wings.flatMap(wing => [
              row(GO.wing(fleet.id, wing.id), wing.name, { depth: 1, dot: wingDoing(env, fleet, wing).color, value: full(wing.shipIds.length) }),
              ...(has(`wing:${wing.id}`) ? env.shipsOf(wing.shipIds).map(ship => row(GO.ship(env, ship), shipName(env, ship), { depth: 2 })) : []),
            ]),
            ...(has(`fleet:${fleet.id}`) ? env.shipsOf(fleet.shipIds).filter(ship => !inWing.has(ship.id)).map(ship => row(GO.ship(env, ship), shipName(env, ship), { depth: 1 })) : []),
          ];
        }) },
        ...(loose.length ? [{ title: 'Without a fleet', rows: loose.map(ship => row(GO.ship(env, ship), shipName(env, ship))) }] : []),
      ];
    }
    case 'crew': {
      const fleetOf = (shipId: string | null | undefined) => (shipId ? env.ship(shipId)?.fleetId ?? null : null);
      const groups = [...env.fleets.map(fleet => ({ title: fleet.name, pilots: env.pilots.filter(pilot => fleetOf(pilot.assignedShipId) === fleet.id) })), { title: 'Without a fleet', pilots: env.pilots.filter(pilot => !env.fleet(fleetOf(pilot.assignedShipId) ?? '')) }];
      return groups.filter(group => group.pilots.length).map(group => ({ title: group.title, rows: group.pilots.map(pilot => row(GO.pilot(pilot.id), pilot.name, { dot: pilot.assignedShipId ? HQ_COLOR.active : HQ_COLOR.idle })) }));
    }
    case 'assets': {
      const list = assetsOf(env);
      const open = path.find(token => token.startsWith('type:'))?.slice(5) ?? ASSET_TYPES.find(type => list.some(asset => asset.type === type.name && has(`item:${asset.item}`)))?.name;
      return [
        { title: 'Types', rows: ASSET_TYPES.filter(type => list.some(asset => asset.type === type.name)).flatMap(type => {
          const own = list.filter(asset => asset.type === type.name);
          const items = open === type.name ? largest([...new Set(own.map(asset => asset.item))].filter(item => RESOURCE_REGISTRY[item]).map(item => ({ item, worth: sum(own.filter(asset => asset.item === item), asset => asset.worth) })), entry => entry.worth).slice(0, 12) : [];
          return [row(GO.type(type.name), type.name, { dot: typeColor(type.name), value: plain(sum(own, asset => asset.worth)) }), ...items.map(entry => row(GO.item(entry.item), env.good(entry.item), { depth: 1, value: plain(entry.worth) }))];
        }) },
        { title: 'Places', rows: assetPlaces(env).slice(0, 20).map(entry => row(GO.place(entry.place), placeName(env, entry.place), { value: plain(entry.worth) })) },
      ];
    }
    case 'money': return [
      { title: 'Income', rows: INCOME_SOURCES.map(id => row(GO.source(id), INCOME_INFO[id].label, { dot: INCOME_INFO[id].color, value: signed(amountOf(env.io, id)) })) },
      { title: 'Costs', rows: COST_SOURCES.map(id => row(GO.source(id), sourceLabel(id), { dot: HQ_COLOR.cost, value: signed(amountOf(env.io, id)) })) },
    ];
    case 'trade': {
      const used = new Set(env.routes.flatMap(route => [route.fromSystemId, route.toSystemId]));
      const open = path.find(token => token.startsWith('station:'))?.slice(8);
      const stations = [...new Set([...used, ...(open ? [open] : [])])].filter(id => env.system(id)?.stationId && env.charted(id));
      return [
        { title: 'Routes', rows: env.routes.flatMap(route => [
          row(GO.route(route.id), route.name, { dot: routeState(env, route).color ?? HQ_COLOR.active, value: signed(env.by[`r:${route.id}`] ?? 0) }),
          ...(has(`route:${route.id}`) ? env.history.runs.filter(run => run.routeId === route.id).slice(-6).reverse().map(run => row(GO.run(route.id, run.id), clock(run.endedAt, env.now), { depth: 1, value: profitOf(run) === null ? 'Stored' : signed(profitOf(run) ?? 0) })) : []),
        ]) },
        { title: 'Stations on your routes', rows: stations.map(id => row(GO.station(id), env.place(id))) },
      ].filter(group => group.rows.length);
    }
    case 'industry': {
      const used = largest(Object.entries(env.usedPerHour), ([, units]) => units).slice(0, 14);
      return [
        { title: 'Lines', rows: productionLines(env).map(line => row(GO.line(line.id), line.name, { dot: line.job ? HQ_COLOR.active : HQ_COLOR.idle, value: line.job ? 'Running' : 'Idle' })) },
        ...(used.length ? [{ title: 'Used per hour', rows: used.map(([id, units]) => row(GO.item(id), env.good(id), { value: plain(units) })) }] : []),
      ];
    }
    case 'territory': return [{ title: 'Regions', rows: regionStandings(env).filter(region => region.known > 0 || has(`region:${region.index}`)).flatMap(region => [
      row(GO.region(region.index), region.name, { value: region.influence >= 1 ? full(region.influence) : `${region.known} known` }),
      ...(has(`region:${region.index}`) ? region.systems.filter(system => env.charted(system.id)).map(system => row(GO.system(env, system.id), system.name, { depth: 1, dot: system.id === env.homeId ? HQ_COLOR.active : region.posts.some(post => post.systemId === system.id) ? HQ_COLOR.good : undefined })) : []),
    ]) }];
    case 'progress': return [{ title: 'Paths', rows: FOCUS_IDS.map(id => row(GO.rank(id), FOCUS_DEFINITIONS[id].name, { value: `Rank ${pathRank(env.state, id)}` })) }];
    default: return [];
  }
}

/** <summary>The bars above a timed page: the last week of one amount, for picking a period.</summary> */
export interface HqStrip {
  label: string;
  total: string;
  columns: Array<HqColumn & { from: number; to: number }>;
}

const STRIP_STEPS = 42;

function stripAmount(env: HqEnv, path: HqPath): { label: string; color: string; of: (bucket: HistoryBucket) => number; detailed?: boolean } {
  const last = splitToken(path[path.length - 1] ?? '');
  const fleet = path.find(token => token.startsWith('fleet:'));
  const { kind, id } = fleet && (last.kind === 'wing' || last.kind === 'ship') ? splitToken(fleet) : last;
  const by = (key: string) => (bucket: HistoryBucket) => bucket.by?.[key] ?? 0;
  const all = (prefix: string, weigh: (key: string) => number = () => 1) => (bucket: HistoryBucket) => Object.entries(bucket.by ?? {}).reduce((total, [key, value]) => (key.startsWith(prefix) ? total + value * weigh(key.slice(prefix.length)) : total), 0);
  switch (kind) {
    case 'fleet': return { label: last.kind === 'fleet' ? 'Earned by this fleet' : `Earned by ${env.fleet(id)?.name ?? 'its fleet'}`, color: HQ_COLOR.active, of: by(`f:${id}`), detailed: true };
    case 'route': return { label: 'Profit of this route', color: HQ_COLOR.trade, of: by(`r:${id}`), detailed: true };
    case 'station': return { label: 'Net marks here', color: HQ_COLOR.trade, of: by(`y:${id}`), detailed: true };
    case 'source': return { label: sourceLabel(id), color: (INCOME_INFO as Record<string, { color: string }>)[id]?.color ?? HQ_COLOR.cost, of: bucket => amountOf(bucket.io, id) };
    case 'costs': return { label: 'Costs', color: HQ_COLOR.cost, of: bucket => COST_SOURCES.reduce((total, source) => total + (bucket.io[source] ?? 0), 0) };
    case 'trade': case 'runs': case 'stations': case 'contracts': return { label: 'Trade profit', color: HQ_COLOR.trade, of: bucket => (bucket.io.trade ?? 0) + (bucket.io.cargo ?? 0) };
    case 'industry': case 'line': return { label: 'Worth of goods made', color: HQ_COLOR.industry, of: all('m:', env.priceAtHq), detailed: true };
    case 'item': return { label: 'Units made', color: HQ_COLOR.industry, of: by(`m:${id}`), detailed: true };
    case 'performance': return { label: 'Earned by fleets', color: HQ_COLOR.active, of: all('f:'), detailed: true };
    case 'combat': return { label: 'Bounties', color: HQ_COLOR.bounties, of: bucket => bucket.io.bounties ?? 0 };
    default: return { label: 'Income', color: HQ_COLOR.active, of: bucket => incomeOf(bucket.io) };
  }
}

/** <summary>The last week, or as much as is on record, in bars.</summary> */
export function stripOf(env: HqEnv, path: HqPath): HqStrip {
  const amount = stripAmount(env, path);
  const week: TimeWindow = env.week;
  const columns = overTime(env, [amount], amount.detailed, week, STRIP_STEPS);
  const size = columns.length ? (week.to - week.from) / columns.length : 0;
  const inside = overTime(env, [amount], amount.detailed, env.window, 24);
  const total = sum(inside, column => column.segments[0].value);
  return { label: amount.label, total: amount.label === 'Units made' ? full(total) : signed(total), columns: columns.map((column, index) => ({ ...column, from: week.from + index * size, to: week.from + (index + 1) * size })) };
}
