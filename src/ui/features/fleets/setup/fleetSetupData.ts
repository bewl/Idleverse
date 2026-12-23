import type { PilotInstance, WingType } from '@/types/game.types';
import { COMMANDER_BONUS_LABELS, COMMANDER_SKILL_DEFINITIONS } from '@/game/systems/fleet/commander.config';
import { splitIconLabel } from '@/ui/components/ThemedIcon';

/** <summary>Every wing type with its label and a plain line on what a wing of that type does.</summary> */
export const WING_TYPES: ReadonlyArray<{ value: WingType; label: string; purpose: string }> = [
  { value: 'mining', label: 'Mining', purpose: 'mines the belt the fleet is assigned to' },
  { value: 'hauling', label: 'Hauling', purpose: 'carries ore home so miners keep working' },
  { value: 'combat', label: 'Combat', purpose: 'fights hostiles and can escort haulers' },
  { value: 'recon', label: 'Recon', purpose: 'scans systems and finds sites' },
  { value: 'industrial', label: 'Industrial', purpose: 'refines and supports on site' },
];

/** <summary>The bonuses a fleet commander's command training gives, with their labels.</summary> */
export function commanderBonuses(commander: PilotInstance): Array<{ key: string; label: string; value: number }> {
  return Object.keys(COMMANDER_BONUS_LABELS)
    .map(key => {
      const value = Object.values(COMMANDER_SKILL_DEFINITIONS).reduce((sum, definition) => {
        const effect = definition.effectPerLevel.find(entry => entry.key === key);
        return sum + (effect ? effect.value * (commander.commandSkills?.levels[definition.id] ?? 0) : 0);
      }, 0);
      return { key, label: splitIconLabel(COMMANDER_BONUS_LABELS[key]).text, value };
    })
    .filter(bonus => bonus.value > 0);
}
