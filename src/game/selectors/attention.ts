import type { GameState } from '@/types/game.types';
import type { PanelId } from '@/stores/uiStore';
import { getFleetStorageCapacity, getFleetStoredCargo, getOperationalFleetShipIds } from '@/game/systems/fleet/wings.logic';
import { canAffordRecipe } from '@/game/systems/manufacturing/manufacturing.logic';
import { MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';

export interface AttentionItem {
  id: string;
  label: string;
  detail: string;
  severity: 'pending' | 'danger';
  panelId: PanelId;
}

export interface FleetStorageEntry {
  fleetId: string;
  fleetName: string;
  used: number;
  capacity: number;
  fraction: number;
}

export const STORAGE_WARNING_FRACTION = 0.9;

export function selectFleetStorage(state: GameState): FleetStorageEntry[] {
  const { fleets, ships, pilots } = state.systems.fleet;
  return Object.values(fleets).flatMap<FleetStorageEntry>(fleet => {
    const operational = new Set(getOperationalFleetShipIds(fleet));
    const mining = fleet.shipIds.some(shipId => operational.has(shipId) && !!ships[shipId]?.assignedBeltId);
    if (!mining) return [];
    const capacity = getFleetStorageCapacity(fleet, ships, pilots, state.modifiers);
    if (capacity <= 0) return [];
    const used = getFleetStoredCargo(fleet);
    return [{ fleetId: fleet.id, fleetName: fleet.name, used, capacity, fraction: Math.min(1, used / capacity) }];
  });
}

export function selectAttentionItems(state: GameState): AttentionItem[] {
  const items: AttentionItem[] = [];
  const { manufacturing, reprocessing } = state.systems;

  if (state.unlocks['system-manufacturing'] && manufacturing.queue.length === 0 && Object.values(MANUFACTURING_RECIPES).some(recipe => !recipe.isTech2 && canAffordRecipe(recipe.id, 1, state))) {
    items.push({ id: 'manufacturing-idle', label: 'Factory idle', detail: 'No manufacturing job queued', severity: 'pending', panelId: 'manufacturing' });
  }
  if (state.unlocks['system-reprocessing'] && reprocessing.queue.length === 0) {
    items.push({ id: 'reprocessing-idle', label: 'Refinery idle', detail: 'No ore batch queued', severity: 'pending', panelId: 'reprocessing' });
  }
  for (const entry of selectFleetStorage(state)) {
    if (entry.fraction < STORAGE_WARNING_FRACTION) continue;
    items.push({
      id: `storage-${entry.fleetId}`,
      label: `${entry.fleetName} hold ${Math.round(entry.fraction * 100)}% full`,
      detail: entry.fraction >= 1 ? 'Mining has stopped until ore is hauled' : 'Ore hold nearly full',
      severity: entry.fraction >= 1 ? 'danger' : 'pending',
      panelId: 'fleet',
    });
  }
  return items;
}
