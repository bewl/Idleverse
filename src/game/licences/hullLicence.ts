import type { LicenceRequirement } from '@/types/licence.types';
import { HULL_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';

/** <summary>The licence a corporation needs to build a hull and to put it into service, or undefined when the hull needs none.</summary> */
export function hullLicence(hullId: string): LicenceRequirement | undefined {
  const resourceId = HULL_DEFINITIONS[hullId]?.resourceId;
  if (!resourceId) return undefined;
  return Object.values(MANUFACTURING_RECIPES).find(recipe => (recipe.outputs[resourceId] ?? 0) > 0)?.requiredLicence;
}
