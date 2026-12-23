import type { GameState } from '@/types/game.types';
import type { PanelId } from '@/stores/uiStore';
import { MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';
import { factoryLines, getResearchSpeedMultiplier, jobSeconds, jobSecondsLeft, unitsMade } from '@/game/systems/manufacturing/manufacturing.logic';
import { batchSeconds } from '@/game/tree/industrialistRules';
import { ORE_BELTS } from '@/game/systems/mining/mining.config';
import { RESOURCE_REGISTRY } from '@/game/resources/resourceRegistry';
import { getSystemById } from '@/game/galaxy/galaxy.gen';
import { HULL_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { selectScans } from '@/game/selectors/scans';
import { parseBeltKey } from '@/game/systems/mining/beltKeys';

export type RunningTimerKind =
  | 'manufacturing'
  | 'reprocessing'
  | 'research'
  | 'copy'
  | 'warp'
  | 'transit'
  | 'haul'
  | 'courier'
  | 'scan'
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

function systemName(state: GameState, systemId: string): string {
  const seed = state.galaxy?.seed;
  if (seed === undefined) return systemId;
  return getSystemById(seed, systemId)?.name ?? systemId;
}

function queuedSuffix(count: number): string | null {
  return count > 0 ? `+${count} queued` : null;
}

function manufacturingTimer(state: GameState): RunningTimer[] {
  const { queue } = state.systems.manufacturing;
  if (queue.length === 0) return [];
  const lines = factoryLines(state);
  return lines.flatMap((line, index): RunningTimer[] => {
    const job = queue[index];
    const recipe = job ? MANUFACTURING_RECIPES[job.recipeId] : undefined;
    if (!recipe) return [];
    return [{
      id: index === 0 ? `manufacturing:${job.recipeId}` : `manufacturing:${index}:${job.recipeId}`,
      kind: 'manufacturing',
      label: unitsMade(job.recipeId, job.quantity) > 1 ? `${recipe.name} ×${unitsMade(job.recipeId, job.quantity)}` : recipe.name,
      detail: index === 0 ? queuedSuffix(queue.length - Math.min(queue.length, lines.length)) : line.systemId === state.systems.factions.homeStationSystemId ? 'Second line at HQ' : 'Outpost line',
      remainingSeconds: jobSecondsLeft(state, job, line.speed),
      totalSeconds: jobSeconds(state, job.recipeId, job.quantity, line.speed),
      panelId: 'manufacturing',
      systemId: null,
    }];
  });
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
    remainingSeconds: Math.max(0, batchSeconds(state) - job.progress),
    totalSeconds: batchSeconds(state),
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
      detail: `Jump ${Math.min(order.currentLeg + 1, legs)} of ${legs}${id.startsWith('fleet:') && fleets[id.slice('fleet:'.length)]?.isScanning ? ' · then scans' : ''}`,
      remainingSeconds: hasLeg ? Math.max(0, duration - elapsed) : null,
      totalSeconds: hasLeg ? duration : null,
      panelId: 'fleet',
      systemId: order.destinationSystemId,
    }];
  });
}

function courierTimers(state: GameState, now: number): RunningTimer[] {
  return (state.systems.market.shipments ?? []).map(shipment => {
    const names = Object.keys(shipment.goods).map(id => RESOURCE_REGISTRY[id]?.name ?? id);
    return {
      id: `courier:${shipment.id}`,
      kind: 'courier',
      label: `Courier → ${systemName(state, shipment.toSystemId)}`,
      detail: names.length > 1 ? `${names[0]} and ${names.length - 1} more` : names[0] ?? null,
      remainingSeconds: Math.max(0, (shipment.arrivesAt - now) / 1000),
      totalSeconds: (shipment.arrivesAt - shipment.departedAt) / 1000,
      panelId: 'starmap',
      systemId: shipment.toSystemId,
    };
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
        detail: 'at HQ',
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
        detail: wing.hqOffloadStartedAt ? 'offloading at HQ' : 'to HQ',
        remainingSeconds: null,
        totalSeconds: null,
        panelId: 'fleet',
        systemId: null,
      });
    }
  }
  return timers;
}

function scanTimers(state: GameState, now: number): RunningTimer[] {
  return selectScans(state, now).flatMap(scan => scan.fleets.map<RunningTimer>(fleet => {
    const base = { id: `scan:fleet:${fleet.id}`, kind: 'scan' as const, panelId: 'system' as const, systemId: scan.systemId };
    if (scan.signals === null) return { ...base, label: `${fleet.name} in ${scan.systemName}`, detail: 'starting the scan', remainingSeconds: null, totalSeconds: null };
    if (scan.signals === 0) return { ...base, label: `${fleet.name} in ${scan.systemName}`, detail: 'new signals in', remainingSeconds: scan.freshInSeconds, totalSeconds: scan.cycleHours * 3600 };
    return { ...base, label: `${fleet.name} in ${scan.systemName}`, detail: `${scan.signals} signal${scan.signals === 1 ? '' : 's'}`, remainingSeconds: scan.remainingSeconds, totalSeconds: scan.totalSeconds };
  }));
}

function beltRespawnTimers(state: GameState, now: number): RunningTimer[] {
  return Object.entries(state.systems.mining.beltRespawnAt ?? {}).flatMap<RunningTimer>(([poolKey, respawnAt]) => {
    if (!respawnAt || respawnAt <= now) return [];
    const parsed = parseBeltKey(poolKey);
    if (!parsed) return [];
    const def = ORE_BELTS[parsed.beltId];
    return [{
      id: `belt:${poolKey}`,
      kind: 'belt-respawn',
      label: `${def?.name ?? parsed.beltId} respawn`,
      detail: `mined out in ${systemName(state, parsed.systemId)}`,
      remainingSeconds: (respawnAt - now) / 1000,
      totalSeconds: def?.respawnSeconds ?? null,
      panelId: 'mining',
      systemId: parsed.systemId,
    }];
  });
}

export function selectRunningTimers(state: GameState, now: number): RunningTimer[] {
  const timers = [
    ...warpTimer(state, now),
    ...transitTimers(state, now),
    ...scanTimers(state, now),
    ...haulTimers(state),
    ...courierTimers(state, now),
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
