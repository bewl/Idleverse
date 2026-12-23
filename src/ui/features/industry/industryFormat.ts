import { RESOURCE_REGISTRY, formatResourceAmount } from '@/game/resources/resourceRegistry';

/** <summary>The most jobs the factory queue holds.</summary> */
export const MANUFACTURING_QUEUE_LIMIT = 50;

/** <summary>Display name for a resource id.</summary> */
export function resourceName(resourceId: string): string {
  return RESOURCE_REGISTRY[resourceId]?.name ?? resourceId.replace(/-/g, ' ');
}

/** <summary>Formats an marks-per-hour figure with a sign, e.g. "+4.1K/h".</summary> */
export function formatIskPerHour(value: number): string {
  const sign = value >= 0 ? '+' : '−';
  return `${sign}${formatResourceAmount(Math.abs(value), 0)}/h`;
}
