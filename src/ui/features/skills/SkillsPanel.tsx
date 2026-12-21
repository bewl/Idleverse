import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { SKILL_CATEGORIES, SKILL_DEFINITIONS } from '@/game/systems/skills/skills.config';
import { isTutorialStepCurrent } from '@/game/progression/tutorialSequence';
import { SKILL_ROMAN, skillLevelTotals } from '@/game/selectors/skills';
import { SkillQueueView } from '@/ui/features/skills/SkillQueueView';
import { SkillCatalogue } from '@/ui/features/skills/SkillCatalogue';
import { DockedHeader } from '@/ui/primitives';

function categoryOf(skillId: string | null | undefined): string | null {
  if (!skillId) return null;
  return Object.entries(SKILL_CATEGORIES).find(([, ids]) => ids.includes(skillId))?.[0] ?? null;
}

/** <summary>The Skills panel: the skill in training, the queue in time, and every corporation skill to plan from.</summary> */
export function SkillsPanel() {
  const info = useGameStore(useShallow(s => {
    const skills = s.state.systems.skills;
    const totals = skillLevelTotals(skills);
    return {
      activeSkillId: skills.activeSkillId,
      activeLevel: skills.activeSkillId ? (skills.levels[skills.activeSkillId] ?? 0) + 1 : 0,
      done: totals.done,
      total: totals.total,
      pilotsTraining: Object.values(s.state.systems.fleet.pilots ?? {}).filter(pilot => !!pilot.skills?.activeSkillId).length,
      tutorialTrade: isTutorialStepCurrent(s.state, 'queue-first-skill'),
    };
  }));
  const saved = useUiStore(s => s.panelStates.skills);
  const setPanelState = useUiStore(s => s.setPanelState);
  const focusTarget = useUiStore(s => s.focusTarget);
  const clearFocus = useUiStore(s => s.clearFocus);
  const [openSkillId, setOpenSkillId] = useState<string | null>(() => (info.tutorialTrade ? 'trade' : saved.selectedSkillId ?? null));
  const [category, setCategory] = useState<string>(() => (info.tutorialTrade ? 'trade' : null)
    ?? (saved.activeCategory && saved.activeCategory in SKILL_CATEGORIES ? saved.activeCategory : null)
    ?? categoryOf(info.activeSkillId)
    ?? 'mining');

  useEffect(() => {
    if (focusTarget?.entityType !== 'skill') return;
    const target = categoryOf(focusTarget.entityId);
    if (target) setCategory(target);
    setOpenSkillId(focusTarget.entityId);
    clearFocus();
  }, [focusTarget, clearFocus]);

  useEffect(() => {
    setPanelState('skills', { activeCategory: category, selectedSkillId: openSkillId });
  }, [category, openSkillId, setPanelState]);

  const openSkill = (skillId: string | null) => {
    const target = categoryOf(skillId);
    if (target) setCategory(target);
    setOpenSkillId(skillId);
  };

  const summary = [
    info.activeSkillId ? `Training ${SKILL_DEFINITIONS[info.activeSkillId]?.name ?? info.activeSkillId} ${SKILL_ROMAN[info.activeLevel]}` : 'Nothing training',
    `${info.done} of ${info.total} levels`,
    info.pilotsTraining > 0 ? `${info.pilotsTraining} pilot${info.pilotsTraining === 1 ? '' : 's'} training` : null,
  ].filter(Boolean).join(' · ');

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DockedHeader title="Skills" summary={summary} />
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-6 pt-1">
        <div className="flex flex-col gap-5">
          <SkillQueueView onOpenSkill={openSkill} />
          <SkillCatalogue
            category={category}
            onCategoryChange={id => { setCategory(id); setOpenSkillId(null); }}
            openSkillId={openSkillId}
            onOpenSkill={openSkill}
          />
        </div>
      </div>
    </div>
  );
}
