import type { GameState, SkillsState } from '@/types/game.types';
import { SKILL_CATEGORIES, SKILL_DEFINITIONS } from '@/game/systems/skills/skills.config';
import { prerequisitesMetBy, projectedSkillLevels } from '@/game/systems/skills/skills.logic';
import { skillTrainingSeconds } from '@/game/balance/constants';

const EFFECT_TEXT: Record<string, string> = {
  'mining-yield': 'ore from every belt',
  'belt-pool-size': 'belt size',
  'belt-respawn-speed': 'faster belt respawn',
  'belt-scan-quality': 'belt scan detail',
  'ice-yield': 'ice from ice belts',
  'drone-yield': 'drone ore',
  'mining-barge-bonus': 'barge mining',
  'mining-frigate-bonus': 'mining frigate yield',
  'ore-hold-capacity': 'ore hold',
  'haul-speed': 'haul speed',
  'hauler-cargo-bonus': 'hauler cargo',
  'cargo-transfer-speed': 'cargo transfer speed',
  'ship-bonus': 'ship performance',
  'warp-speed': 'warp speed',
  'frigate-bonus': 'frigate performance',
  'destroyer-bonus': 'destroyer performance',
  'cruiser-bonus': 'cruiser performance',
  'gunnery-bonus': 'weapon damage',
  'combat-bonus': 'fleet combat strength',
  'manufacturing-speed': 'faster manufacturing',
  'reprocessing-efficiency': 'refining yield',
  'blueprint-research-speed': 'faster blueprint research',
  'scan-speed': 'faster scans',
  'scan-strength': 'scan strength',
  'sensor-strength': 'sensor strength',
  'cpu-capacity': 'CPU',
  'sell-price-bonus': 'sell prices',
  'broker-fee-reduction': 'lower broker fees',
  'sales-tax-reduction': 'lower sales tax',
};

const UNLOCK_TEXT: Record<string, string> = {
  'system-manufacturing': 'Opens the factory',
  'system-reprocessing': 'Opens the refinery',
  'system-market': 'Opens the market',
  'system-exploration': 'Opens exploration scanning',
  'recipe-ship-frigate': 'Frigate recipe',
  'recipe-ship-mining-frigate': 'Mining frigate recipe',
  'recipe-ship-hauler': 'Hauler recipe',
  'recipe-ship-destroyer': 'Destroyer recipe',
  'recipe-ship-cruiser': 'Cruiser recipe',
  'combat-raid': 'Raid orders for fleets',
  'loot-relic-sites': 'Relic sites',
  'loot-data-sites': 'Data sites',
};

/** <summary>Roman numerals for skill levels 0–5; level 0 is an empty string.</summary> */
export const SKILL_ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'] as const;

/** <summary>Plain wording for one skill effect at a given total value, e.g. "+5% ore from every belt".</summary> */
export function describeSkillEffect(modifier: string, value: number): string {
  if (modifier === 'ore-scan-depth') return `+${value} ore scan depth`;
  const percent = Math.round(value * 1000) / 10;
  return `+${percent}% ${EFFECT_TEXT[modifier] ?? modifier.replace(/-/g, ' ')}`;
}

/** <summary>Plain wording for an unlock key granted by a skill.</summary> */
export function describeSkillUnlock(unlockKey: string): string {
  return UNLOCK_TEXT[unlockKey] ?? unlockKey.replace(/-/g, ' ');
}

/** <summary>What one level of a skill adds, joined into a single line.</summary> */
export function describeSkillLevel(skillId: string): string {
  const def = SKILL_DEFINITIONS[skillId];
  if (!def) return '';
  return def.effects.map(effect => describeSkillEffect(effect.modifier, effect.valuePerLevel)).join(', ');
}

/** <summary>Skills that list this skill at exactly this level as a prerequisite.</summary> */
export function skillsOpenedAt(skillId: string, level: number): string[] {
  return Object.values(SKILL_DEFINITIONS)
    .filter(def => def.prerequisiteSkills?.[skillId] === level)
    .map(def => def.id);
}

/** <summary>Where a skill stands for the corporation.</summary> */
export type SkillStatus = 'maxed' | 'training' | 'queued' | 'ready' | 'locked';

/** <summary>A skill's trained level, the level it reaches once the queue finishes, and its status.</summary> */
export interface SkillStanding {
  level: number;
  pendingLevel: number;
  trainingLevel: number | null;
  status: SkillStatus;
}

/** <summary>Works out a skill's standing from the skills state.</summary> */
export function skillStanding(skills: SkillsState, skillId: string, projected = projectedSkillLevels(skills)): SkillStanding {
  const level = skills.levels[skillId] ?? 0;
  const pendingLevel = Math.max(level, projected[skillId] ?? 0);
  const trainingLevel = skills.activeSkillId === skillId ? level + 1 : null;
  const status: SkillStatus = level >= 5
    ? 'maxed'
    : trainingLevel !== null
      ? 'training'
      : pendingLevel > level
        ? 'queued'
        : prerequisitesMetBy(projected, skillId)
          ? 'ready'
          : 'locked';
  return { level, pendingLevel, trainingLevel, status };
}

/** <summary>Trained levels out of the maximum, for one category or every skill shown in a category.</summary> */
export function skillLevelTotals(skills: SkillsState, category?: string): { done: number; total: number } {
  const ids = category ? SKILL_CATEGORIES[category] ?? [] : Object.values(SKILL_CATEGORIES).flat();
  return {
    done: ids.reduce((sum, id) => sum + Math.min(5, skills.levels[id] ?? 0), 0),
    total: ids.length * 5,
  };
}

/** <summary>The level in training, with its timing in seconds.</summary> */
export interface ActiveTraining {
  skillId: string;
  level: number;
  totalSeconds: number;
  remainingSeconds: number;
}

/** <summary>One queue entry as it will play out: the levels it trains and when it ends, in seconds from now.</summary> */
export interface QueueSegment {
  index: number;
  skillId: string;
  fromLevel: number;
  toLevel: number;
  seconds: number;
  endsInSeconds: number;
}

/** <summary>The whole training timeline: the level in training, then each queued entry in order.</summary> */
export interface SkillQueueProjection {
  active: ActiveTraining | null;
  segments: QueueSegment[];
  totalSeconds: number;
}

/** <summary>Lays the training queue out in time, starting from the level in training.</summary> */
export function projectSkillQueue(skills: SkillsState): SkillQueueProjection {
  const projected = { ...skills.levels };
  let elapsed = 0;
  let active: ActiveTraining | null = null;
  const activeDef = skills.activeSkillId ? SKILL_DEFINITIONS[skills.activeSkillId] : undefined;
  if (skills.activeSkillId && activeDef) {
    const level = (skills.levels[skills.activeSkillId] ?? 0) + 1;
    const totalSeconds = skillTrainingSeconds(activeDef.rank, level);
    const remainingSeconds = Math.max(0, totalSeconds - skills.activeProgress);
    active = { skillId: skills.activeSkillId, level, totalSeconds, remainingSeconds };
    projected[skills.activeSkillId] = level;
    elapsed = remainingSeconds;
  }
  const segments: QueueSegment[] = [];
  skills.queue.forEach((entry, index) => {
    const def = SKILL_DEFINITIONS[entry.skillId];
    const start = (projected[entry.skillId] ?? 0) + 1;
    if (!def || start > entry.targetLevel) return;
    let seconds = 0;
    for (let level = start; level <= entry.targetLevel; level += 1) seconds += skillTrainingSeconds(def.rank, level);
    elapsed += seconds;
    projected[entry.skillId] = entry.targetLevel;
    segments.push({ index, skillId: entry.skillId, fromLevel: start, toLevel: entry.targetLevel, seconds, endsInSeconds: elapsed });
  });
  return { active, segments, totalSeconds: elapsed };
}

/** <summary>Seconds to train a skill from one level up to and including another.</summary> */
export function secondsBetweenLevels(skillId: string, fromLevel: number, toLevel: number): number {
  const def = SKILL_DEFINITIONS[skillId];
  if (!def) return 0;
  let seconds = 0;
  for (let level = fromLevel + 1; level <= toLevel; level += 1) seconds += skillTrainingSeconds(def.rank, level);
  return seconds;
}

/** <summary>Skills that open a new part of the game, can be trained now and are not trained yet, quickest first.</summary> */
export function suggestUnlockSkills(state: GameState, limit = 3): string[] {
  const skills = state.systems.skills;
  const projected = projectedSkillLevels(skills);
  return Object.values(SKILL_DEFINITIONS)
    .filter(def => def.unlocks?.length && (projected[def.id] ?? 0) === 0 && prerequisitesMetBy(projected, def.id))
    .sort((a, b) => skillTrainingSeconds(a.rank, 1) - skillTrainingSeconds(b.rank, 1))
    .slice(0, limit)
    .map(def => def.id);
}
