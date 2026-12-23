import { SPACE_NAME } from '@/game/words';
import { useMemo } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { selectFleetSummaries, type FleetSummary } from '@/game/selectors/fleets';
import { FLEET_JOB_LABEL, JOB_SORT_LABEL, selectFleetJobs, worstSecurity, type FleetJob, type FleetJobKind, type JobOption } from '@/game/selectors/fleetJobs';
import { compareDelta, formatCompareValue, type CompareTone } from '@/ui/primitives/compare';
import { planTravel } from '@/game/selectors/leads';
import { formatCountdown } from '@/ui/primitives/format';

const REFRESH_MS = 3000;

let cache: { key: string; value: FleetJob[] } | null = null;

/**
 * <summary>A fleet's jobs for the map's job bar, refreshed every few seconds of game time. Results are shared between callers asking about the same fleet at the same moment.</summary>
 * <param name="fleetId">The fleet, or null for none.</param>
 */
export function useFleetJobs(fleetId: string | null): FleetJob[] {
  const seed = useGameStore(s => s.state.galaxy.seed);
  const bucket = useGameStore(s => Math.floor(s.state.lastUpdatedAt / REFRESH_MS));
  const routeCount = useGameStore(s => (s.state.systems.fleet.tradeRoutes ?? []).length);
  const ordered = useGameStore(s => (fleetId ? !!s.state.systems.fleet.fleets[fleetId]?.fleetOrder : false));
  return useMemo(() => {
    if (!fleetId) return [];
    const key = `${seed}|${fleetId}|${bucket}|${routeCount}|${ordered}`;
    if (cache?.key === key) return cache.value;
    const value = selectFleetJobs(useGameStore.getState().state, generateGalaxy(seed), fleetId);
    cache = { key, value };
    return value;
  }, [bucket, fleetId, ordered, routeCount, seed]);
}

/** <summary>The fleet summary for one fleet, refreshed with the game.</summary> */
export function useFleetSummary(fleetId: string | null): FleetSummary | null {
  const state = useGameStore(s => s.state);
  return useMemo(() => (fleetId ? selectFleetSummaries(state).find(summary => summary.id === fleetId) ?? null : null), [fleetId, state]);
}

/**
 * <summary>A Move job's option for one picked system: the trip there and the move order.</summary>
 * <returns>The option, or null when the fleet cannot reach the system or is already there.</returns>
 */
export function moveOption(fleetId: string, fromSystemId: string, toSystemId: string, toName: string): JobOption | null {
  const state = useGameStore.getState().state;
  const plan = planTravel(state, generateGalaxy(state.galaxy.seed), fleetId, fromSystemId, toSystemId);
  if (!plan) return null;
  return {
    id: `move|${fleetId}|${toSystemId}`,
    kind: 'move',
    systemId: toSystemId,
    title: `Move to ${toName}`,
    reason: 'The fleet flies there and waits for its next job. Anything it is doing now stops.',
    payoff: null,
    ...plan,
    order: { type: 'move', fleetId, destinationId: toSystemId },
  };
}

/** <summary>A job's best place reduced to numbers: a short value for its button, the tone of its change against what the fleet does now, and every compared row for a tooltip.</summary> */
export interface JobPitch {
  short: string;
  tone: CompareTone;
  detail: string;
  top: JobOption | null;
}

const SECURITY_NAME: Record<string, string> = SPACE_NAME;

/** <summary>A place's trip as "2 jumps · 2m 28s · Lit space", or "here".</summary> */
export function optionTripText(option: JobOption): string {
  const worst = worstSecurity(option.legSecurity);
  const trip = option.hops === 0 ? 'here' : `${option.hops} ${option.hops === 1 ? 'jump' : 'jumps'} · ${formatCountdown(option.travelSeconds)}`;
  return worst ? `${trip} · ${SECURITY_NAME[worst]}` : trip;
}

function rowsText(option: JobOption): string {
  return (option.compare ?? [])
    .filter(row => row.format !== 'text')
    .map(row => {
      const delta = compareDelta(row);
      return `${row.label}: ${formatCompareValue(row.format, row.now)} → ${formatCompareValue(row.format, row.next)}${delta ? ` (${delta.text})` : ''}`;
    })
    .join('\n');
}

/** <summary>Reduces a job to numbers for its button: the value its best place is sorted by and the percentage change against what the fleet does now. Haul shows the hold; a locked job shows its lock.</summary> */
export function jobPitch(job: FleetJob, summary: FleetSummary | null): JobPitch {
  if (job.kind === 'move') return { short: 'any star', tone: 'neutral', detail: 'Pick a star to see its trip time and security.', top: null };
  if (job.locked && job.options.length === 0) return { short: job.lockedShort ?? job.locked, tone: 'neutral', detail: job.locked, top: null };
  const top = job.options[0] ?? null;
  if (!top) return { short: 'nothing in reach', tone: 'neutral', detail: '', top: null };
  if (job.kind === 'haul') {
    const percent = summary?.holdFraction != null ? `${Math.round(summary.holdFraction * 100)}%` : '—';
    return { short: `hold ${percent} · ${top.hops === 0 ? 'here' : formatCountdown(top.travelSeconds)}`, tone: 'neutral', detail: rowsText(top), top };
  }
  const sortLabel = JOB_SORT_LABEL[job.kind];
  const row = sortLabel ? top.compare?.find(candidate => candidate.label === sortLabel) : undefined;
  const value = row ? formatCompareValue(row.format, row.next) : top.title;
  const delta = row ? compareDelta(row) : null;
  const percent = delta?.text.match(/\(([^)]+)\)/)?.[1] ?? null;
  return { short: percent ? `${value} · ${percent}` : value, tone: delta?.tone ?? 'neutral', detail: rowsText(top), top };
}

/** <summary>The text a job's map label shows for one place: the value it is sorted by, or the job name.</summary> */
export function jobLabelText(option: JobOption, kind: FleetJobKind): string {
  const sortLabel = JOB_SORT_LABEL[kind];
  const row = sortLabel ? option.compare?.find(candidate => candidate.label === sortLabel) : undefined;
  return row ? formatCompareValue(row.format, row.next) : FLEET_JOB_LABEL[kind];
}
