import type { HistoryEvent, HistoryEventKind, RecordId } from '@/types/history.types';
import { corpFocuses, FOCUS_DEFINITIONS, FOCUS_IDS, type FocusId } from '@/game/focus/focus.config';
import { chartersOf } from '@/game/paths/charters';
import { openContracts } from '@/game/paths/contract.rules';
import { contractTitle } from '@/game/paths/contracts';
import { openExpeditions } from '@/game/paths/expeditions';
import { partnersOf } from '@/game/paths/partners';
import { regionName } from '@/game/paths/places';
import { FIRST_RANK_NAME, nextRankStep, pathCount, pathRank, RANK_STEPS, TOP_RANK } from '@/game/paths/ranks';
import { selectRunningTimers, type RunningTimerKind } from '@/game/selectors/runningTimers';
import { npcCorpLabel } from '@/game/systems/corporations/npcCorps';
import type { HqEnv } from '@/ui/features/hq/model/env';
import { clock, count, full, plain, signed, span } from '@/ui/features/hq/model/format';
import { GO } from '@/ui/features/hq/model/paths';
import { columnChart, fleetCell, gauge, isk, link, none, num, overTimeOf, sideBySide, systemCell, table, tile, time, when, word } from '@/ui/features/hq/model/parts';
import { HQ_COLOR, type HqPage, type HqPath, type HqTable } from '@/ui/features/hq/model/types';

/** <summary>Something with a known time ahead of it.</summary> */
export interface Coming {
  id: string;
  at: number;
  what: string;
  happens: string;
  kind: string;
  go?: HqPath;
}

const TIMER_KIND: Record<RunningTimerKind, { kind: string; happens: string; go: HqPath }> = {
  manufacturing: { kind: 'Factory', happens: 'Job done', go: ['jobs'] },
  reprocessing: { kind: 'Refinery', happens: 'Batch refined', go: ['jobs'] },
  research: { kind: 'Research', happens: 'Research done', go: ['blueprints'] },
  copy: { kind: 'Research', happens: 'Copies ready', go: ['blueprints'] },
  warp: { kind: 'Flight', happens: 'Arrives', go: ['fleets'] },
  transit: { kind: 'Flight', happens: 'Arrives', go: ['fleets'] },
  haul: { kind: 'Flight', happens: 'Unloaded', go: ['fleets'] },
  scan: { kind: 'Scan', happens: 'Scan done', go: ['fleets'] },
  courier: { kind: 'Courier', happens: 'Goods delivered', go: ['moving'] },
  'belt-respawn': { kind: 'Belt', happens: 'Ore is back', go: ['systems'] },
};

function timerPath(env: HqEnv, id: string, systemId: string | null, fallback: HqPath): HqPath {
  const [, owner, ownerId] = id.split(':');
  if (owner === 'fleet' && env.fleet(ownerId)) return GO.fleet(ownerId);
  const ship = owner === 'ship' ? env.ship(ownerId) : undefined;
  if (ship) return GO.ship(env, ship);
  const fleet = owner === 'wing' ? env.fleets.find(entry => entry.wings?.some(wing => wing.id === ownerId)) : undefined;
  if (fleet) return GO.wing(fleet.id, ownerId);
  return id.startsWith('belt:') && systemId && env.charted(systemId) ? GO.system(env, systemId) : fallback;
}

/** <summary>Everything with a known time, soonest first.</summary> */
export function comingUp(env: HqEnv): Coming[] {
  return env.once('coming', () => {
    const { state } = env;
    const list: Coming[] = selectRunningTimers(state, env.now).flatMap(timer => {
      if (timer.remainingSeconds === null) return [];
      const info = TIMER_KIND[timer.kind];
      return [{ id: timer.id, at: env.now + timer.remainingSeconds * 1000, what: timer.label, happens: info.happens, kind: info.kind, go: timerPath(env, timer.id, timer.systemId, info.go) }];
    });
    for (const contract of openContracts(state)) if (contract.dueAt) list.push({ id: `contract:${contract.id}`, at: contract.dueAt, what: contractTitle(state, contract), happens: 'Contract is due', kind: 'Contract', go: ['contracts'] });
    for (const loan of state.paths?.loans ?? []) list.push({ id: `loan:${loan.id}`, at: loan.dueAt, what: `Loan of ${plain(loan.amount)}`, happens: `${plain(loan.owed)} is taken`, kind: 'Loan', go: ['networth'] });
    for (const partner of partnersOf(state)) list.push({ id: `partner:${partner.corpId}`, at: partner.dayEndsAt, what: npcCorpLabel(state, partner.corpId), happens: `Day ends, ${full(partner.delivered)} of ${full(partner.unitsPerDay)} delivered`, kind: 'Partner', go: ['contracts'] });
    for (const trip of openExpeditions(state)) list.push({ id: `trip:${trip.fleetId}`, at: trip.returnsAt, what: env.fleet(trip.fleetId)?.name ?? 'Expedition', happens: 'Back from its expedition', kind: 'Expedition', go: ['discoveries'] });
    for (const charter of chartersOf(state)) if (charter.next) list.push({ id: `charter:${charter.regionIndex}`, at: charter.next.at, what: regionName(state.galaxy.seed, charter.regionIndex), happens: 'New charter plan starts', kind: 'Charter', go: ['charter'] });
    return list.filter(entry => entry.at >= env.now - 60_000).sort((a, b) => a.at - b.at);
  });
}

/** <summary>What each path has reached and what comes next.</summary> */
export function progressPage(env: HqEnv): HqPage {
  const followed = corpFocuses(env.state.corp);
  const paths = FOCUS_IDS.map(id => ({ id, name: FOCUS_DEFINITIONS[id].name, rank: pathRank(env.state, id), next: nextRankStep(env.state, id) }));
  const closest = paths.filter(path => path.next).map(path => ({ ...path, done: Math.min(1, pathCount(env.state, path.next!.counter) / path.next!.goal) })).sort((a, b) => b.done - a.done)[0];
  return {
    sub: 'What you have reached in the four paths and what is next',
    links: [{ label: 'Open Paths', to: { panel: 'paths' } }],
    tiles: [
      tile('Ranks reached', `${paths.reduce((total, path) => total + path.rank, 0)} of ${paths.length * TOP_RANK}`),
      tile('Following', followed.map(id => FOCUS_DEFINITIONS[id].name).join(', ')),
      tile('Closest rank', closest ? `${closest.name} ${closest.next?.rank}` : 'All reached', closest ? `${Math.floor(closest.done * 100)}% there` : undefined, undefined, closest && GO.rank(closest.id)),
      tile('Coming up', count(comingUp(env).length, 'thing'), comingUp(env)[0] ? `next in ${span(comingUp(env)[0].at - env.now)}` : undefined, undefined, ['coming']),
    ],
    first: [table('paths', 'The four paths', ['Path', 'Rank', 'Next goal', 'Progress', 'Opens', 'Followed'], paths.map(path => {
      const have = path.next ? pathCount(env.state, path.next.counter) : 0;
      return [
        link(path.name, GO.rank(path.id)), gauge(path.rank / TOP_RANK, HQ_COLOR.active, `${path.rank} of ${TOP_RANK}`), path.next ? word(path.next.goalText) : none('All reached'),
        path.next ? gauge(have / path.next.goal, HQ_COLOR.plain, `${plain(Math.min(have, path.next.goal))} of ${plain(path.next.goal)}`) : none(), path.next ? word(path.next.unlockName) : none(), followed.includes(path.id) ? word('Yes', HQ_COLOR.goodText) : none('No'),
      ];
    }), '')],
    tables: [eventTable(env, env.history.events.filter(event => event.kind === 'rank').reverse(), 'Ranks reached so far', paths.some(path => path.rank > 1) ? 'Ranks reached from now on are listed here.' : 'No rank above the first yet.')],
  };
}

/** <summary>Everything with a time on it.</summary> */
export function comingPage(env: HqEnv): HqPage {
  const list = comingUp(env);
  const kinds = [...new Set(list.map(entry => entry.kind))].map(kind => ({ kind, amount: list.filter(entry => entry.kind === kind).length })).sort((a, b) => b.amount - a.amount);
  const within = (hours: number) => list.filter(entry => entry.at - env.now <= hours * 3_600_000).length;
  return {
    sub: 'Everything with a known time, soonest first',
    tiles: [
      tile('Next', list[0] ? span(list[0].at - env.now) : '–', list[0]?.what, undefined, list[0]?.go),
      tile('Within 1 hour', full(within(1))), tile('Within 24 hours', full(within(24))), tile('In all', full(list.length)),
    ],
    charts: [sideBySide('coming-kinds', 'By kind', kinds.map(entry => ({ label: entry.kind, value: entry.amount, color: HQ_COLOR.plain, note: 'coming up' })), 'Nothing has a time on it now.', full)],
    tables: [table('coming', 'Coming up', ['In', 'What', 'What happens', 'Kind', 'At'], list.map(entry => [{ ...time(entry.at - env.now), left: true }, entry.go ? link(entry.what, entry.go) : word(entry.what), word(entry.happens), word(entry.kind), when(env, entry.at)]), 'Nothing has a time on it now. Flights, jobs, training and contracts show here.', { limit: 25 })],
  };
}

/** <summary>The names of the kinds of events.</summary> */
export const EVENT_KIND: Record<HistoryEventKind, string> = { rank: 'Rank', licence: 'Licence', research: 'Research', discovery: 'Discovery', raid: 'Raid', post: 'Post', contract: 'Contract', fight: 'Fight', crew: 'Crew', market: 'Market' };

/** <summary>Where an event leads: its system, its fleet, or the section about its kind.</summary> */
export function eventPath(env: HqEnv, event: HistoryEvent): HqPath | undefined {
  if (event.fleetId && env.fleet(event.fleetId)) return GO.fleet(event.fleetId);
  if (event.systemId && env.charted(event.systemId)) return GO.system(env, event.systemId);
  return ({ rank: ['progress'], licence: ['licences'], research: ['blueprints'], discovery: ['discoveries'], contract: ['contracts'], fight: ['combat'], crew: ['pilots'], post: ['posts'], raid: ['posts'], market: ['stations'] } as Record<HistoryEventKind, HqPath>)[event.kind];
}

/** <summary>Events of the period, newest first.</summary> */
export function eventsIn(env: HqEnv): HistoryEvent[] {
  return env.history.events.filter(event => event.at >= env.window.from && event.at <= env.window.to).reverse();
}

function eventTable(env: HqEnv, events: readonly HistoryEvent[], title: string, empty: string): HqTable {
  return table('events', title, ['Time', 'What happened', 'Details', 'Kind', 'Where', 'Fleet'], events.map(event => [
    when(env, event.at), word(event.title, event.tone === 'bad' ? HQ_COLOR.badText : event.tone === 'good' ? HQ_COLOR.goodText : undefined), event.body ? word(event.body) : none(), word(EVENT_KIND[event.kind]), systemCell(env, event.systemId), fleetCell(env, event.fleetId),
  ]), empty, { limit: 20 });
}

/** <summary>Everything that happened.</summary> */
export function logPage(env: HqEnv): HqPage {
  const events = eventsIn(env);
  const kinds = [...new Set(events.map(event => event.kind))].map(kind => ({ kind, amount: events.filter(event => event.kind === kind).length })).sort((a, b) => b.amount - a.amount);
  return {
    sub: 'Everything that happened, the last 500 on record',
    tiles: [
      tile('Events', full(events.length)),
      tile('Good news', full(events.filter(event => event.tone === 'good').length)),
      tile('Bad news', full(events.filter(event => event.tone === 'bad').length)),
      tile('Most common', kinds[0] ? EVENT_KIND[kinds[0].kind] : '–', kinds[0] ? full(kinds[0].amount) : undefined),
    ],
    charts: [
      columnChart('log-time', 'Events over time', overTimeOf(env, events.map(event => event.at), 'events', HQ_COLOR.plain), 'Nothing happened in this period.', { format: full }),
      sideBySide('log-kinds', 'By kind', kinds.map(entry => ({ label: EVENT_KIND[entry.kind], value: entry.amount, color: HQ_COLOR.plain, note: 'events' })), 'Nothing happened in this period.', full),
    ],
    tables: [eventTable(env, events, 'Every event', 'Nothing happened in this period. Fights, finds, ranks, research and raids are listed here.')],
  };
}

const RECORD_LABEL: Record<RecordId, string> = { topWorth: 'Highest net worth', bestDay: 'Best day of income', bestRun: 'Best trade run', bestBounty: 'Largest bounty', bestFind: 'Best site', worstRun: 'Worst trade run' };
const RECORD_IDS = Object.keys(RECORD_LABEL) as RecordId[];

/** <summary>All-time bests.</summary> */
export function recordsPage(env: HqEnv): HqPage {
  const { records } = env.history;
  const held = RECORD_IDS.filter(id => records[id]);
  return {
    sub: `The best and worst since ${clock(env.history.startedAt, env.now)}`,
    tiles: held.map(id => tile(RECORD_LABEL[id], id === 'topWorth' ? plain(records[id]!.value) : signed(records[id]!.value), clock(records[id]!.at, env.now))),
    tables: [table('records', 'All-time records', ['Record', 'Marks', 'When', 'What', 'Who'], held.map(id => {
      const record = records[id]!;
      const route = record.routeId ? env.routes.find(entry => entry.id === record.routeId) : undefined;
      return [word(RECORD_LABEL[id]), isk(record.value, id !== 'topWorth'), when(env, record.at), route ? link(record.label ?? route.name, GO.route(route.id)) : record.label ? word(record.label) : none(), fleetCell(env, record.fleetId)];
    }), 'No records yet. The first trade run, bounty and full day of income set them.')],
  };
}

/** <summary>One path: its ranks, what each opens and how far the next one is.</summary> */
export function rankPage(env: HqEnv, id: string): HqPage | null {
  if (!(FOCUS_IDS as readonly string[]).includes(id)) return null;
  const focus = id as FocusId;
  const rank = pathRank(env.state, focus);
  const next = nextRankStep(env.state, focus);
  const have = next ? pathCount(env.state, next.counter) : 0;
  return {
    sub: `${FOCUS_DEFINITIONS[focus].name}, rank ${rank} of ${TOP_RANK}${corpFocuses(env.state.corp).includes(focus) ? '. You follow this path' : ''}`,
    links: [{ label: 'Open Paths', to: { panel: 'paths' } }],
    tiles: [
      tile('Rank', `${rank} of ${TOP_RANK}`),
      ...(next ? [tile(`To rank ${next.rank}`, `${plain(Math.min(have, next.goal))} of ${plain(next.goal)}`, next.goalText), tile('Opens', next.unlockName, next.unlockText)] : [tile('Next rank', 'All reached')]),
    ],
    tables: [table('rank-steps', 'Every rank', ['Rank', 'Opens', 'What it does', 'Goal', 'Progress', 'State'], [
      [num(1, '1'), word(FIRST_RANK_NAME[focus]), none(), none('From the start'), none(), word('Reached', HQ_COLOR.goodText)],
      ...RANK_STEPS[focus].map(step => {
        const done = pathCount(env.state, step.counter);
        return [num(step.rank, String(step.rank)), word(step.unlockName), word(step.unlockText), word(step.goalText), gauge(done / step.goal, HQ_COLOR.plain, `${plain(Math.min(done, step.goal))} of ${plain(step.goal)}`), step.rank <= rank ? word('Reached', HQ_COLOR.goodText) : step.rank === rank + 1 ? word('Next', HQ_COLOR.activeText) : word('Later', HQ_COLOR.soft)];
      }),
    ], '')],
  };
}
