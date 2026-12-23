import { FOCUS_DEFINITIONS, type FocusId } from '@/game/focus/focus.config';
import { STARTING_SYSTEM_ID } from '@/game/galaxy/charted';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { nearestLowsec } from '@/game/focus/founding';
import { formatCredits, formatResourceAmount, RESOURCE_REGISTRY } from '@/game/resources/resourceRegistry';
import { FOCUS_LICENCES } from '@/game/licences/focusLicences';
import { HULL_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { LICENCES } from '@/game/licences/licences.config';
import { licenceName } from '@/game/licences/licences.logic';
import { startLicences } from '@/game/selectors/licences';
import { SECURITY_LABEL } from '@/ui/inspector/inspectorData';

/** <summary>One line of the comparison between focuses.</summary> */
export interface FocusFact {
  label: string;
  value: string;
}

/** <summary>The labels of the founding comparison, in order; every focus fills each one.</summary> */
export const FOCUS_FACT_LABELS = ['Earns from', 'Grows by', 'First move', 'Ships', 'Marks', 'Goods at HQ', 'Licences', 'Starts in', '20% off'] as const;

function countedHulls(hulls: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const hull of hulls) counts.set(hull, (counts.get(hull) ?? 0) + 1);
  return [...counts].map(([hull, count]) => `${count} × ${HULL_DEFINITIONS[hull]?.name ?? hull}`).join(', ');
}

/**
 * <summary>The names of the licences that cost less for a focus, in one line.</summary>
 * <param name="focus">The focus.</param>
 */
export function cheaperLicenceNames(focus: FocusId): string {
  const { own, start } = FOCUS_LICENCES[focus];
  return own.filter(id => (start[id] ?? 0) < LICENCES[id].steps.length).map(id => LICENCES[id].name).join(', ');
}

/**
 * <summary>What a new corporation gets from a focus, one fact per label in FOCUS_FACT_LABELS.</summary>
 * <param name="focus">The focus.</param>
 * <param name="seed">The galaxy seed, for the starting system.</param>
 */
export function foundingFacts(focus: FocusId, seed: number): FocusFact[] {
  const definition = FOCUS_DEFINITIONS[focus];
  const { start } = definition;
  const system = start.place === 'border' ? nearestLowsec(seed, 1)[0] : generateGalaxy(seed).find(item => item.id === STARTING_SYSTEM_ID);
  const goods = Object.entries(start.goods).map(([id, amount]) => `${formatResourceAmount(amount, 0)} ${RESOURCE_REGISTRY[id]?.name ?? id}`).join(', ');
  const values: Record<(typeof FOCUS_FACT_LABELS)[number], string> = {
    'Earns from': definition.earnsFrom,
    'Grows by': definition.growsBy,
    'First move': definition.firstMove,
    Ships: countedHulls(start.hulls),
    Marks: formatCredits(start.credits),
    'Goods at HQ': goods || 'None',
    Licences: startLicences(focus).map(licenceName).join(', '),
    'Starts in': system ? `${system.name}, ${SECURITY_LABEL[system.security]}` : 'Home system',
    '20% off': cheaperLicenceNames(focus),
  };
  return FOCUS_FACT_LABELS.map(label => ({ label, value: values[label] }));
}
