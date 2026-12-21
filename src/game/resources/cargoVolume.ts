import { COMPONENT_RESOURCE_IDS, MINERAL_IDS, MODULE_RESOURCE_IDS, ORE_IDS } from '@/game/resources/resourceRegistry';

/** <summary>Hold space one unit of each kind of good takes, in m³. Ore matches the mining hold rule of one unit per m³.</summary> */
export const UNIT_VOLUME_M3 = {
  ore: 1,
  mineral: 1,
  component: 4,
  module: 8,
} as const;

const VOLUME_BY_ID: Record<string, number> = Object.fromEntries([
  ...ORE_IDS.map(id => [id, UNIT_VOLUME_M3.ore]),
  ...MINERAL_IDS.map(id => [id, UNIT_VOLUME_M3.mineral]),
  ...COMPONENT_RESOURCE_IDS.map(id => [id, UNIT_VOLUME_M3.component]),
  ...MODULE_RESOURCE_IDS.map(id => [id, UNIT_VOLUME_M3.module]),
]);

/** <summary>Hold space one unit of a good takes, in m³; 1 for any good not listed.</summary> */
export function unitVolumeM3(resourceId: string): number {
  return VOLUME_BY_ID[resourceId] ?? 1;
}

/** <summary>How many whole units of a good fit in a hold of the given size.</summary> */
export function unitsThatFit(capacityM3: number, resourceId: string): number {
  return Math.max(0, Math.floor(capacityM3 / unitVolumeM3(resourceId)));
}
