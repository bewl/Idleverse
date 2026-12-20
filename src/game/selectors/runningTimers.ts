import type { GameState } from '@/types/game.types';
import type { PanelId } from '@/stores/uiStore';
import { SKILL_DEFINITIONS } from '@/game/systems/skills/skills.config';
import { trainingSecondsForNextLevel } from '@/game/systems/skills/skills.logic';
import { MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';
import { getManufacturingSpeedMultiplier, getResearchSpeedMultiplier } from '@/game/systems/manufacturing/manufacturing.logic';
import { BATCH_TIME_SECONDS } from '@/game/systems/reprocessing/reprocessing.config';
import { ORE_BELTS } from '@/game/systems/mining/mining.config';
import { RESOURCE_REGISTRY } from '@/game/resources/resourceRegistry';
import { getSystemById } from '@/game/galaxy/galaxy.gen';
import { HULL_DEFINITIONS } from '@/game/systems/fleet/fleet.config';

export type RunningTimerKind =
  | 'skill'
  | 'manufacturing'
  | 'reprocessing'
  | 'research'
  | 'copy'
  | 'warp'
  | 'transit'
  | 'haul'
  | 'belt-respawn';

export interface RunningTimer {
  id: string;
  kind: RunningTimerKind;
  label: string;
  detail: string | null;
  remainingSeconds: number | null;
  totalSeconds: number | null;
  panelId: PanelId;
  systemId: string | null;
}

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];

function systemName(state: GameState, systemId: string): string {
  const seed = state.galaxy?.seed;
  if (seed === undefined) return systemId;
  return getSystemById(seed, systemId)?.name ?? systemId;
}

function queuedSuffix(count: number): string | null {
  return count > 0 ? `+${count} queued` : null;
}

function skillTimer(state: GameState): RunningTimer[] {
  const skills = state.systems.skills;
  if (!skills.activeSkillId) return [];
  const def = SKILL_DEFINITIONS[skills.activeSkillId];
  const level = skills.levels[skills.activeSkillId] ?? 0;
  const total = trainingSecondsForNextLevel(skills.activeSkillId, level);
  if (!def || !Number.isFinite(total)) return [];
  return [{
    id: `skill:${skills.activeSkillId}`,
    kind: 'skill',
    label: `${def.name} ${ROMAN[level + 1] ?? level + 1}`,
    detail: queuedSuffix(Math.max(0, skills.queue.length - 1)),
    remainingSeconds: Math.max(0, total - skills.activeProgress),
    totalSeconds: total,
    panelId: 'skills',
    systemId: null,
  }];
}

function manufacturingTimer(state: GameState): RunningTimer[] {
  const queue = state.systems.manufacturing.queue;
  const job = queue[0];
  if (!job) return [];
  const recipe = MANUFACTURING_RECIPES[job.recipeId];
  if (!recipe) return [];
  const speed = Math.max(0.01, getManufacturingSpeedMultiplier(state));
  const work = recipe.timeCost * job.quantity;
  return [{
    id: `manufacturing:${job.recipeId}`,
    kind: 'manufacturing',
    label: job.quantity > 1 ? `${recipe.name} ×${job.quantity}` : recipe.name,
    detail: queuedSuffix(queue.length - 1),
    remainingSeconds: Math.max(0, work - job.progress) / speed,
    totalSeconds: work / speed,
    panelId: 'manufacturing',
    systemId: null,
  }];
}

function reprocessingTimer(state: GameState): RunningTimer[] {
  const queue = state.systems.reprocessing.queue;
  const job = queue[0];
  if (!job) return [];
  const oreName = RESOURCE_REGISTRY[job.oreId]?.name ?? job.oreId;
  return [{
    id: `reprocessing:${job.oreId}`,
    kind: 'reprocessing',
    label: `Refining ${oreName}`,
    detail: queuedSuffix(queue.length - 1),
    remainingSeconds: Math.max(0, BATCH_TIME_SECONDS - job.progress),
    totalSeconds: BATCH_TIME_SECONDS,
    panelId: 'reprocessing',
    systemId: null,
  }];
}

function blueprintName(state: GameState, blueprintId: string): string {
  const blueprint = state.systems.manufacturing.blueprints.find(entry => entry.id === blueprintId);
  if (!blueprint) return 'Blueprint';
  return MANUFACTURING_RECIPES[blueprint.itemId]?.name ?? blueprint.itemId;
}

function researchTimers(state: GameState): RunningTimer[] {
  const speed = Math.max(0.01, getResearchSpeedMultiplier(state));
  const { researchJobs, copyJobs } = state.systems.manufacturing;
  const research = researchJobs.map<RunningTimer>(job => ({
    id: `research:${job.id}`,
    kind: 'research',
    label: `Research ${blueprintName(state, job.blueprintId)}`,
    detail: `to level ${job.targetLevel}`,
    remainingSeconds: Math.max(0, job.totalTime - job.progress) / speed,
    totalSeconds: job.totalTime / speed,
    panelId: 'manufacturing',
    systemId: null,
  }));
  const copies = copyJobs.map<RunningTimer>(job => ({
    id: `copy:${job.id}`,
    kind: 'copy',
    label: `Copy ${blueprintName(state, job.blueprintId)}`,
    detail: `${job.runs} run${job.runs === 1 ? '' : 's'}`,
    remainingSeconds: Math.max(0, job.totalTime - job.progress) / speed,
    totalSeconds: job.totalTime / speed,
    panelId: 'manufacturing',
    systemId: null,
  }));
  return [...research, ...copies];
}

function warpTimer(state: GameState, now: number): RunningTimer[] {
  const warp = state.galaxy?.warp;
  if (!warp) return [];
  const elapsed = (now - warp.startedAt) / 1000;
  return [{
    id: 'warp',
    kind: 'warp',
    label: `Warp to ${systemName(state, warp.toSystemId)}`,
    detail: `from ${systemName(state, warp.fromSystemId)}`,
    remainingSeconds: Math.max(0, warp.durationSeconds - elapsed),
    totalSeconds: warp.durationSeconds,
    panelId: 'starmap',
    systemId: warp.toSystemId,
  }];
}

function transitTimers(state: GameState, now: number): RunningTimer[] {
  const { fleets, ships } = state.systems.fleet;
  const movers: Array<{ id: string; name: string; order: NonNullable<typeof fleets[string]['fleetOrder']> }> = [];

  for (const fleet of Object.values(fleets)) {
    if (fleet.fleetOrder) movers.push({ id: `fleet:${fleet.id}`, name: fleet.name, order: fleet.fleetOrder });
  }
  for (const ship of Object.values(ships)) {
    if (ship.fleetId || !ship.fleetOrder) continue;
    const name = ship.customName ?? HULL_DEFINITIONS[ship.shipDefinitionId]?.name ?? 'Ship';
    movers.push({ id: `ship:${ship.id}`, name, order: ship.fleetOrder });
  }

  return movers.flatMap<RunningTimer>(({ id, name, order }) => {
    const legs = Math.max(0, order.route.length - 1);
    if (legs === 0 || order.currentLeg >= legs) return [];
    const duration = order.legDurationSeconds;
    const hasLeg = typeof duration === 'number' && duration > 0 && order.legDepartedAt > 0;
    const elapsed = hasLeg ? (now - order.legDepartedAt) / 1000 : 0;
    return [{
      id: `transit:${id}`,
      kind: 'transit',
      label: `${name} → ${systemName(state, order.destinationSystemId)}`,
      detail: `Jump ${Math.min(order.currentLeg + 1, legs)} of ${legs}`,
      remainingSeconds: hasLeg ? Math.max(0, duration - elapsed) : null,
      totalSeconds: hasLeg ? duration : null,
      panelId: 'fleet',
      systemId: order.destinationSystemId,
    }];
  });
}

function haulTimers(state: GameState): RunningTimer[] {
  const timers: RunningTimer[] = [];
  for (const fleet of Object.values(state.systems.fleet.fleets)) {
    if (fleet.hqOffloadStartedAt) {
      timers.push({
        id: `haul:fleet:${fleet.id}`,
        kind: 'haul',
        label: `${fleet.name} offloading`,
        detail: 'at Corp HQ',
        remainingSeconds: null,
        totalSeconds: null,
        panelId: 'fleet',
        systemId: fleet.currentSystemId,
      });
    }
    for (const wing of fleet.wings) {
      if (!wing.isDispatched) continue;
      timers.push({
        id: `haul:wing:${wing.id}`,
        kind: 'haul',
        label: `${wing.name} hauling`,
        detail: wing.hqOffloadStartedAt ? 'offloading at Corp HQ' : 'to Corp HQ',
        remainingSeconds: null,
        totalSeconds: null,
        panelId: 'fleet',
        systemId: null,
      });
    }
  }
  return timers;
}

function beltRespawnTimers(state: GameState, now: number): RunningTimer[] {
  return Object.entries(state.systems.mining.beltRespawnAt ?? {}).flatMap<RunningTimer>(([beltId, respawnAt]) => {
    if (!respawnAt || respawnAt <= now) return [];
    const def = ORE_BELTS[beltId];
    return [{
      id: `belt:${beltId}`,
      kind: 'belt-respawn',
      label: `${def?.name ?? beltId} respawn`,
      detail: 'belt depleted',
      remainingSeconds: (respawnAt - now) / 1000,
      totalSeconds: def?.respawnSeconds ?? null,
      panelId: 'mining',
      systemId: null,
    }];
  });
}

export function selectRunningTimers(state: GameState, now: number): RunningTimer[] {
  const timers = [
    ...warpTimer(state, now),
    ...transitTimers(state, now),
    ...haulTimers(state),
    ...skillTimer(state),
    ...manufacturingTimer(state),
    ...reprocessingTimer(state),
    ...researchTimers(state),
    ...beltRespawnTimers(state, now),
  ];
  return timers.sort((left, right) => {
    if (left.remainingSeconds === null && right.remainingSeconds === null) return 0;
    if (left.remainingSeconds === null) return 1;
    if (right.remainingSeconds === null) return -1;
    return left.remainingSeconds - right.remainingSeconds;
  });
}
