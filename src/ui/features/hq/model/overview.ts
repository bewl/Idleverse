import { LICENCE_IDS } from '@/game/licences/licences.config';
import { licenceStep } from '@/game/licences/licences.logic';
import { FOCUS_DEFINITIONS, FOCUS_IDS } from '@/game/focus/focus.config';
import { chartersOf } from '@/game/paths/charters';
import { openContracts } from '@/game/paths/contract.rules';
import { partnersOf } from '@/game/paths/partners';
import { nextRankStep, pathCount, pathRank, TOP_RANK } from '@/game/paths/ranks';
import { costsOf, earnedFrom, incomeOf, INCOME_SOURCES, worthIn, worthTotal, type TimeWindow } from '@/game/history/window';
import type { HistoryEvent } from '@/types/history.types';
import { ASSET_TYPES, assetsOf, assetTotal } from '@/ui/features/hq/model/assets';
import type { HqEnv } from '@/ui/features/hq/model/env';
import { clock, dayName, full, percent, plain, signed, signedPercent, span } from '@/ui/features/hq/model/format';
import { fleetTime, TIME_PARTS } from '@/ui/features/hq/model/fleets';
import { fleetDoing } from '@/ui/features/hq/model/motion';
import { madeIn, productionLines } from '@/ui/features/hq/model/industry';
import { activeSources, INCOME_INFO, sourceLabel } from '@/ui/features/hq/model/money';
import { largest, overTime, sum } from '@/ui/features/hq/model/parts';
import { GO } from '@/ui/features/hq/model/paths';
import { comingUp, EVENT_KIND, eventPath, eventsIn } from '@/ui/features/hq/model/progress';
import { profitOf } from '@/ui/features/hq/model/runs';
import { regionMapOf, regionStandings } from '@/ui/features/hq/model/territory';
import { HQ_COLOR, type HqColumn, type HqLegendItem, type HqMap, type HqPath } from '@/ui/features/hq/model/types';

const HEADLINES = 5;
const OF_ONE_KIND = 2;

/** <summary>The latest news, with no more than two of one kind unless there is nothing else.</summary> */
function headlines(events: readonly HistoryEvent[]): HistoryEvent[] {
  const seen: Record<string, number> = {};
  const mixed = events.filter(event => (seen[event.kind] = (seen[event.kind] ?? 0) + 1) <= OF_ONE_KIND).slice(0, HEADLINES);
  const rest = events.filter(event => !mixed.includes(event)).slice(0, HEADLINES - mixed.length);
  return [...mixed, ...rest].sort((a, b) => b.at - a.at);
}

/** <summary>An amount of marks coming in or going out, for the money flow and the money steps.</summary> */
export interface MoneyPart {
  id: string;
  label: string;
  value: number;
  color: string;
  go?: HqPath;
}

/** <summary>Everything the Overview draws.</summary> */
export interface HqOverviewData {
  worth: { label: string; value: string; change: string; good: boolean; facts: Array<{ label: string; value: string; go?: HqPath }> };
  week: {
    window: TimeWindow;
    line: Array<{ at: number; value: number }>;
    bars: Array<HqColumn & { from: number; to: number }>;
    barLabel: string;
    days: Array<{ at: number; label: string }>;
    events: Array<{ id: string; at: number; color: string; title: string; detail: string; go?: HqPath }>;
  };
  flow: { income: MoneyPart[]; costs: MoneyPart[]; text: string };
  events: Array<{ id: string; title: string; detail: string; when: string; color: string; go?: HqPath }>;
  moreEvents: number;
  steps: { value: string; parts: Array<{ id: string; label: string; from: number; to: number; text: string; color: string }> };
  fleets: { value: string; rows: Array<{ id: string; name: string; parts: Array<{ share: number; color: string; label: string; text: string }>; now: string; color: string; earned: string; go: HqPath }>; more: number; key: readonly HqLegendItem[] };
  trade: { value: string; rows: Array<{ id: string; name: string; share: number; runs: number[]; rate: string; change: string; good: boolean; go: HqPath }>; more: number };
  industry: { value: string; rows: Array<{ id: string; name: string; working: string; busy: number | null; note: string; go: HqPath }>; made: string };
  territory: { value: string; map: HqMap };
  progress: { value: string; note: string; rows: Array<{ id: string; name: string; rank: number; goal: string; cells: number[]; go: HqPath }> };
  index: Array<{ title: string; rows: Array<{ label: string; value: string; go: HqPath }> }>;
  coming: Array<{ id: string; left: string; what: string; happens: string; go?: HqPath }>;
}

const TONE: Record<HistoryEvent['tone'], string> = { good: HQ_COLOR.good, plain: HQ_COLOR.plain, bad: HQ_COLOR.bad };
const MARKED = new Set<HistoryEvent['kind']>(['rank', 'raid', 'post']);
const ROWS = 6;

function weekOf(env: HqEnv): HqOverviewData['week'] {
  const window = env.week;
  const readings = worthIn(env.state, window, env.worth);
  const keep = Math.max(1, Math.ceil(readings.length / 170));
  const columns = overTime(env, [{ label: 'income', color: HQ_COLOR.plain, of: bucket => incomeOf(bucket.io) }], false, window, 42);
  const size = (window.to - window.from) / Math.max(1, columns.length);
  const days: Array<{ at: number; label: string }> = [];
  const noon = new Date(window.from);
  noon.setHours(12, 0, 0, 0);
  for (let at = noon.getTime(); at <= window.to; at += 24 * 3_600_000) if (at >= window.from) days.push({ at, label: dayName(at) });
  return {
    window, days, barLabel: `Income, every ${span(size)}`,
    line: readings.filter((_, index) => index % keep === 0 || index === readings.length - 1).map(reading => ({ at: reading.at, value: worthTotal(reading.worth) })),
    bars: columns.map((column, index) => ({ ...column, from: window.from + index * size, to: window.from + (index + 1) * size })),
    events: env.history.events.filter(event => event.at >= window.from && MARKED.has(event.kind)).slice(-8).map(event => ({ id: event.id, at: event.at, color: TONE[event.tone], title: event.title, detail: event.body ?? '', go: eventPath(env, event) })),
  };
}

function moneyOf(env: HqEnv): Pick<HqOverviewData, 'flow' | 'steps'> {
  const { costs } = activeSources(env);
  const earned = incomeOf(env.io);
  const spent = costsOf(env.io);
  const sources = INCOME_SOURCES.map((id): MoneyPart => ({ id, label: INCOME_INFO[id].label, value: earnedFrom(env.io, id), color: INCOME_INFO[id].color, go: GO.source(id) })).filter(part => Math.abs(part.value) >= 1);
  const income = sources.filter(part => part.value > 0);
  const out: MoneyPart[] = [
    ...sources.filter(part => part.value < 0).map(part => ({ ...part, label: `${part.label} loss`, value: -part.value, color: HQ_COLOR.cost })),
    ...costs.map(id => ({ id, label: sourceLabel(id), value: -(env.io[id] ?? 0), color: HQ_COLOR.cost, go: GO.source(id) })),
  ];
  const kept = earned - spent;
  if (kept >= 1) out.unshift({ id: 'kept', label: 'Kept', value: kept, color: HQ_COLOR.active, go: ['networth'] });
  if (kept <= -1) income.push({ id: 'saved', label: 'From savings', value: -kept, color: HQ_COLOR.cost, go: ['networth'] });
  let at = 0;
  const parts = [...sources, ...(spent >= 1 ? [{ id: 'costs', label: 'Costs', value: -spent, color: HQ_COLOR.cost }] : [])].map(part => {
    const from = at;
    at += part.value;
    return { id: part.id, label: part.label, from, to: at, text: signed(part.value), color: part.color };
  });
  return {
    flow: { income, costs: out, text: `${plain(earned)} in, ${plain(spent)} out` },
    steps: { value: signed(kept), parts: parts.length ? [...parts, { id: 'kept', label: 'Kept', from: 0, to: kept, text: signed(kept), color: HQ_COLOR.active }] : [] },
  };
}

function indexOf(env: HqEnv): HqOverviewData['index'] {
  const { state } = env;
  const { manufacturing, reprocessing, factions, fleet } = state.systems;
  const worthOfType = (name: string) => plain(sum(assetsOf(env).filter(asset => asset.type === name), asset => asset.worth));
  const jobs = manufacturing.queue.length + reprocessing.queue.length + manufacturing.researchJobs.length + manufacturing.copyJobs.length;
  const regions = regionStandings(env);
  return [
    { title: 'Fleets and people', rows: [
      { label: 'Fleets', value: full(env.fleets.length), go: ['fleets'] }, { label: 'Wings', value: full(sum(env.fleets, entry => entry.wings?.length ?? 0)), go: ['wings'] }, { label: 'Ships', value: full(env.ships.length), go: ['ships'] },
      { label: 'Pilots', value: full(env.pilots.length), go: ['pilots'] }, { label: 'Fights', value: full(env.history.fights.length), go: ['combat'] },
    ] },
    { title: 'Assets', rows: [
      { label: 'All assets', value: plain(assetTotal(env)), go: ['assets'] }, ...ASSET_TYPES.filter(type => ['Components', 'Ore and minerals', 'Modules'].includes(type.name)).map(type => ({ label: type.name, value: worthOfType(type.name), go: GO.type(type.name) })),
      { label: 'Not in use', value: plain(sum(assetsOf(env).filter(asset => asset.idle), asset => asset.worth)), go: ['unused'] },
    ] },
    { title: 'Space', rows: [
      { label: 'Regions reached', value: full(regions.filter(region => region.known > 0).length), go: ['territory'] }, { label: 'Systems known', value: full(sum(regions, region => region.known)), go: ['systems'] },
      { label: 'Posts', value: full(Object.keys(factions.outposts ?? {}).length), go: ['posts'] }, { label: 'Charters', value: full(chartersOf(state).length), go: ['charter'] }, { label: 'Discoveries', value: full(fleet.discoveries.length), go: ['discoveries'] },
    ] },
    { title: 'Industry and knowledge', rows: [
      { label: 'Production lines', value: full(productionLines(env).length), go: ['industry'] }, { label: 'Jobs', value: full(jobs), go: ['jobs'] }, { label: 'Blueprints', value: full(manufacturing.blueprints.length), go: ['blueprints'] },
      { label: 'Licences held', value: full(sum(LICENCE_IDS, id => Math.min(1, licenceStep(state, id)))), go: ['licences'] }, { label: 'Ranks reached', value: full(sum(FOCUS_IDS, id => pathRank(state, id))), go: ['progress'] },
    ] },
    { title: 'Trade and deals', rows: [
      { label: 'Trade routes', value: full(env.routes.length), go: ['trade'] }, { label: 'Runs on record', value: full(env.history.runs.length), go: ['runs'] }, { label: 'Stations and prices', value: full(env.systems.filter(system => system.stationId && env.charted(system.id)).length), go: ['stations'] },
      { label: 'Contracts and partners', value: full(openContracts(state).length + partnersOf(state).length), go: ['contracts'] }, { label: 'Standing', value: 'See', go: ['standing'] },
    ] },
    { title: 'Money and time', rows: [
      { label: 'Net worth', value: plain(env.netWorth), go: ['networth'] }, { label: 'Costs', value: plain(costsOf(env.io)), go: ['costs'] }, { label: 'Records', value: full(Object.keys(env.history.records).length), go: ['records'] },
      { label: 'Coming up', value: full(comingUp(env).length), go: ['coming'] }, { label: 'Events', value: full(env.history.events.length), go: ['log'] },
    ] },
  ];
}

/** <summary>The Overview, worked out from the game and the period looked at.</summary> */
export function overviewOf(env: HqEnv): HqOverviewData {
  const { state } = env;
  const readings = worthIn(state, env.window, env.worth);
  const isNow = env.window.to >= env.now;
  const last = isNow ? env.worth : readings[readings.length - 1]?.worth ?? env.worth;
  const end = worthTotal(last);
  const gained = readings[0] ? end - worthTotal(readings[0].worth) : 0;
  const income = incomeOf(env.io);
  const spent = costsOf(env.io);
  const events = eventsIn(env);
  const spentTime = env.fleets.map(fleet => ({ fleet, time: fleetTime(env, fleet), earned: env.by[`f:${fleet.id}`] ?? 0 }));
  const total = sum(spentTime, entry => entry.time.total);
  const routeProfit = (id: string) => env.by[`r:${id}`] ?? 0;
  const routes = largest(env.routes, route => routeProfit(route.id));
  const best = Math.max(1, ...routes.map(route => routeProfit(route.id)));
  const lines = productionLines(env);
  const made = madeIn(env);
  const regions = regionStandings(env);
  const paths = FOCUS_IDS.map(id => { const next = nextRankStep(state, id); return { id, rank: pathRank(state, id), next, done: next ? Math.min(1, pathCount(state, next.counter) / next.goal) : 1 }; });
  const closest = largest(paths.filter(path => path.next), path => path.done + path.rank / 1000)[0];
  return {
    worth: {
      label: isNow ? 'Net worth' : `Net worth on ${clock(env.window.to, env.now)}`, value: plain(end), change: `${signed(gained)} in ${span(env.window.to - env.window.from)}`, good: gained >= 0,
      facts: [
        { label: 'Income per hour', value: signed(income / env.hours), go: ['money'] }, { label: 'Costs per hour', value: signed(-spent / env.hours), go: ['costs'] }, { label: 'Cash', value: plain(last.cash), go: ['networth'] }, { label: 'Assets', value: plain(isNow ? assetTotal(env) : last.goods + last.ships + last.posts), go: isNow ? ['assets'] : ['networth'] },
      ],
    },
    week: weekOf(env),
    ...moneyOf(env),
    events: headlines(events).map(event => ({ id: event.id, title: event.title, detail: event.body ?? EVENT_KIND[event.kind], when: clock(event.at, env.now), color: TONE[event.tone], go: eventPath(env, event) })),
    moreEvents: Math.max(0, events.length - 5),
    fleets: {
      value: total > 0 ? percent(sum(spentTime, entry => entry.time.work) / total) : '–', key: TIME_PARTS, more: Math.max(0, env.fleets.length - ROWS),
      rows: largest(spentTime, entry => entry.earned).slice(0, ROWS).map(({ fleet, time, earned }) => ({
        id: fleet.id, name: fleet.name, now: fleetDoing(env, fleet).text, color: fleetDoing(env, fleet).color, earned: `${signed(earned / env.hours)}/h`, go: GO.fleet(fleet.id),
        parts: time.total > 0 ? [time.work, time.travel, time.idle].map((ms, index) => ({ share: ms / time.total, color: TIME_PARTS[index].color, label: TIME_PARTS[index].label.toLowerCase(), text: span(ms) })) : [],
      })),
    },
    trade: {
      value: `${signed(((env.io.trade ?? 0) + (env.io.cargo ?? 0)) / env.hours)}/h`, more: Math.max(0, routes.length - 4),
      rows: routes.slice(0, 4).map(route => {
        const profit = routeProfit(route.id);
        const before = env.byBefore ? env.byBefore[`r:${route.id}`] ?? 0 : 0;
        return {
          id: route.id, name: route.name, share: Math.max(0, profit / best), rate: `${signed(profit / env.hours)}/h`, go: GO.route(route.id),
          runs: env.history.runs.filter(run => run.routeId === route.id && run.endedAt <= env.window.to).slice(-14).flatMap(run => profitOf(run) ?? []),
          change: before > 1 ? signedPercent(profit / before - 1) : '', good: profit >= before,
        };
      }),
    },
    industry: {
      value: plain(sum(made, entry => entry.worth)), made: made.slice(0, 3).map(entry => `${plain(entry.units)} ${env.good(entry.id)}`).join(', '),
      rows: lines.slice(0, 4).map(line => ({ id: line.id, name: line.name, working: line.job ?? 'Nothing to do', busy: line.busy, note: line.busy === null ? 'Time is counted from now on' : `${percent(line.busy)} of the time running${line.leftMs !== null ? `, ${span(line.leftMs)} left` : ''}`, go: GO.line(line.id) })),
    },
    territory: { value: `${regions.filter(region => region.known > 0).length} of ${regions.length}`, map: regionMapOf(env) },
    progress: {
      value: closest ? percent(closest.done) : 'Done', note: closest ? `to ${FOCUS_DEFINITIONS[closest.id].name} rank ${closest.next?.rank}` : 'every rank reached',
      rows: paths.map(path => ({
        id: path.id, name: FOCUS_DEFINITIONS[path.id].name, rank: path.rank, go: GO.rank(path.id), goal: path.next ? `${path.next.goalText}: ${plain(Math.min(pathCount(state, path.next.counter), path.next.goal))} of ${plain(path.next.goal)}` : 'Every rank reached',
        cells: Array.from({ length: TOP_RANK }, (_, index) => (index < path.rank ? 1 : index === path.rank ? path.done : 0)),
      })),
    },
    index: indexOf(env),
    coming: comingUp(env).slice(0, 7).map(entry => ({ id: entry.id, left: span(Math.max(0, entry.at - env.now)), what: entry.what, happens: entry.happens, go: entry.go })),
  };
}
