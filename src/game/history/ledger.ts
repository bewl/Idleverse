import type { GameState } from '@/types/game.types';
import type { FightRecord, HistoryEvent, HistoryState, IskSource, IskTags, RecordEntry, RecordId, RunRecord } from '@/types/history.types';
import { RESOURCE_REGISTRY } from '@/game/resources/resourceRegistry';

/** <summary>The length of the shortest recorded stretch.</summary> */
export const FINE_MS = 5 * 60_000;
/** <summary>How many finished trade runs are kept.</summary> */
export const RUNS_KEPT = 400;
/** <summary>How many events are kept.</summary> */
export const EVENTS_KEPT = 500;
/** <summary>How many fights are kept.</summary> */
export const FIGHTS_KEPT = 300;

/** <summary>The start of the stretch of a given length that a moment falls in.</summary> */
export function stretchStart(atMs: number, lengthMs: number): number {
  return Math.floor(atMs / lengthMs) * lengthMs;
}

/** <summary>The recorded past, or an empty one that starts now.</summary> */
export function historyOf(state: GameState): HistoryState {
  return state.history ?? {
    startedAt: state.lastUpdatedAt,
    open: { at: stretchStart(state.lastUpdatedAt, FINE_MS), io: {} },
    fine: [], hours: [], days: [], runs: [], fights: [], events: [], records: {},
    openCash: state.resources.credits ?? 0,
    made: 0,
  };
}

/** <summary>The state with parts of its history changed.</summary> */
export function withHistory(state: GameState, change: Partial<HistoryState>): GameState {
  return { ...state, history: { ...historyOf(state), ...change } };
}

/** <summary>Adds amounts to the stretch being recorded, by key.</summary> */
export function noteAmounts(state: GameState, amounts: Readonly<Record<string, number>>): GameState {
  const history = historyOf(state);
  const by = { ...history.open.by };
  let changed = false;
  for (const [key, amount] of Object.entries(amounts)) {
    if (!amount) continue;
    by[key] = (by[key] ?? 0) + amount;
    changed = true;
  }
  return changed ? { ...state, history: { ...history, open: { ...history.open, by } } } : state;
}

/**
 * <summary>Records marks that was gained or spent without moving it. Call it on the state from before the marks moves, or together with the change.</summary>
 * <param name="source">What the marks was for.</param>
 * <param name="amount">marks gained, or a negative amount for marks spent.</param>
 * <param name="tags">The fleet, route, system or good it belongs to.</param>
 */
export function noteIsk(state: GameState, source: IskSource, amount: number, tags: IskTags = {}): GameState {
  if (!amount) return state;
  const history = historyOf(state);
  const io = { ...history.open.io, [source]: (history.open.io[source] ?? 0) + amount };
  const noted: GameState = { ...state, history: { ...history, open: { ...history.open, io } } };
  return noteAmounts(noted, {
    ...(tags.fleetId ? { [`f:${tags.fleetId}`]: amount } : {}),
    ...(tags.routeId ? { [`r:${tags.routeId}`]: amount } : {}),
    ...(tags.systemId ? { [`y:${tags.systemId}`]: amount } : {}),
    ...(tags.resourceId && amount > 0 ? { [`g:${tags.resourceId}`]: amount } : {}),
  });
}

/** <summary>Pays marks to the corporation, or takes it for a negative amount, and records what it was for.</summary> */
export function payIsk(state: GameState, source: IskSource, amount: number, tags: IskTags = {}): GameState {
  if (!amount) return state;
  const noted = noteIsk(state, source, amount, tags);
  return { ...noted, resources: { ...noted.resources, credits: (noted.resources.credits ?? 0) + amount } };
}

/** <summary>What selling a good from stock counts as: ore and minerals as mining, finds as exploration, everything built as industry.</summary> */
export function saleSource(resourceId: string): IskSource {
  const category = RESOURCE_REGISTRY[resourceId]?.category ?? '';
  if (category.startsWith('ore') || category === 'mineral') return 'mining';
  return category === 'loot' ? 'exploration' : 'industry';
}

function better(records: HistoryState['records'], id: RecordId, entry: RecordEntry, lower = false): HistoryState['records'] {
  const best = records[id];
  const wins = !best || (lower ? entry.value < best.value : entry.value > best.value);
  return wins ? { ...records, [id]: entry } : records;
}

/** <summary>The state with an all-time best updated when the entry beats it.</summary> */
export function noteRecord(state: GameState, id: RecordId, entry: RecordEntry): GameState {
  const history = historyOf(state);
  const records = better(history.records, id, entry);
  return records === history.records ? state : withHistory(state, { records });
}

/** <summary>Records a finished trade run, and whether it was the best or worst so far.</summary> */
export function noteRun(state: GameState, run: Omit<RunRecord, 'id'>): GameState {
  const history = historyOf(state);
  const made = history.made + 1;
  let records = history.records;
  if (run.income !== null && run.mode !== 'import') {
    const entry = { value: run.income - run.cost, at: run.endedAt, label: run.route, fleetId: run.fleetId, routeId: run.routeId };
    if (entry.value > 0) records = better(records, 'bestRun', entry);
    if (entry.value < 0) records = better(records, 'worstRun', entry, true);
  }
  return noteAmounts(withHistory(state, { made, records, runs: [...history.runs, { ...run, id: `run-${made}` }].slice(-RUNS_KEPT) }), { [`n:${run.routeId}`]: 1 });
}

/** <summary>Records fights, oldest first, and the largest bounty so far.</summary> */
export function noteFights(state: GameState, fights: readonly FightRecord[]): GameState {
  if (fights.length === 0) return state;
  const history = historyOf(state);
  const records = fights.reduce((all, fight) => fight.won && fight.bounty > 0 ? better(all, 'bestBounty', { value: fight.bounty, at: fight.at, label: fight.enemy, fleetId: fight.fleetId }) : all, history.records);
  const counts: Record<string, number> = {};
  for (const fight of fights) { const key = `${fight.won ? 'v' : 'd'}:${fight.fleetId}`; counts[key] = (counts[key] ?? 0) + 1; }
  return noteAmounts(withHistory(state, { records, fights: [...history.fights, ...fights].slice(-FIGHTS_KEPT) }), counts);
}

/** <summary>The events to keep. When there are too many, the oldest of the most common kind goes first, so ranks and licences outlast everyday news.</summary> */
function trimEvents(events: HistoryEvent[]): HistoryEvent[] {
  if (events.length <= EVENTS_KEPT) return events;
  const left: Record<string, number> = {};
  for (const event of events) left[event.kind] = (left[event.kind] ?? 0) + 1;
  const drop: Record<string, number> = {};
  for (let over = events.length - EVENTS_KEPT; over > 0; over--) {
    const kind = Object.keys(left).reduce((most, each) => (left[each] > left[most] ? each : most));
    left[kind] -= 1;
    drop[kind] = (drop[kind] ?? 0) + 1;
  }
  return events.filter(event => !drop[event.kind] || drop[event.kind]-- <= 0);
}

/** <summary>Records events, oldest first.</summary> */
export function noteEvents(state: GameState, events: ReadonlyArray<Omit<HistoryEvent, 'id'>>): GameState {
  if (events.length === 0) return state;
  const history = historyOf(state);
  const added = events.map((event, index) => ({ ...event, id: `event-${history.made + index + 1}` }));
  return withHistory(state, { made: history.made + events.length, events: trimEvents([...history.events, ...added]) });
}
