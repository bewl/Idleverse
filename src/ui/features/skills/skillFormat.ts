import { SKILL_DEFINITIONS } from '@/game/systems/skills/skills.config';
import { SKILL_ROMAN } from '@/game/selectors/skills';

/** <summary>A wall-clock time for a moment in the future: "16:39", "16:39 tomorrow" or "Tue 16:39".</summary> */
export function formatClockTime(atMs: number, nowMs: number): string {
  const at = new Date(atMs);
  const time = at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const startOfToday = new Date(nowMs);
  startOfToday.setHours(0, 0, 0, 0);
  const days = Math.floor((at.getTime() - startOfToday.getTime()) / 86_400_000);
  if (days <= 0) return time;
  if (days === 1) return `${time} tomorrow`;
  if (days < 7) return `${at.toLocaleDateString([], { weekday: 'short' })} ${time}`;
  return `${at.toLocaleDateString([], { month: 'short', day: 'numeric' })} ${time}`;
}

/** <summary>A skill's name with a level or level range, e.g. "Mining IV" or "Mining II–IV".</summary> */
export function skillLevelName(skillId: string, fromLevel: number, toLevel = fromLevel): string {
  const name = SKILL_DEFINITIONS[skillId]?.name ?? skillId;
  return fromLevel === toLevel ? `${name} ${SKILL_ROMAN[toLevel]}` : `${name} ${SKILL_ROMAN[fromLevel]}–${SKILL_ROMAN[toLevel]}`;
}
