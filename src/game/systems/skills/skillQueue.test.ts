import { describe, expect, it } from 'vitest';
import type { SkillsState } from '@/types/game.types';
import { moveSkillQueueEntry, planSkillTraining, projectedSkillLevels, pruneSkillQueue, removeSkillQueueEntry } from '@/game/systems/skills/skills.logic';

function skills(partial: Partial<SkillsState>): SkillsState {
  return { levels: {}, activeSkillId: null, activeProgress: 0, queue: [], ...partial };
}

describe('skill queue planning', () => {
  it('queues missing prerequisites before the skill', () => {
    const plan = planSkillTraining(skills({ levels: { mining: 2 } }), 'mining-barge', 1);
    expect(plan).toEqual([
      { skillId: 'mining', targetLevel: 4 },
      { skillId: 'advanced-mining', targetLevel: 3 },
      { skillId: 'mining-barge', targetLevel: 1 },
    ]);
  });

  it('counts levels already queued or in training', () => {
    const state = skills({ levels: { mining: 3 }, activeSkillId: 'mining', queue: [{ skillId: 'mining', targetLevel: 4 }] });
    expect(projectedSkillLevels(state).mining).toBe(4);
    expect(planSkillTraining(state, 'advanced-mining', 1)).toEqual([{ skillId: 'advanced-mining', targetLevel: 1 }]);
    expect(planSkillTraining(state, 'mining', 4)).toEqual([]);
  });
});

describe('skill queue editing', () => {
  const base = skills({
    levels: { mining: 2 },
    activeSkillId: 'mining',
    queue: [
      { skillId: 'mining', targetLevel: 3 },
      { skillId: 'astrogeology', targetLevel: 1 },
      { skillId: 'trade', targetLevel: 1 },
    ],
  });

  it('never removes the entry in training', () => {
    expect(removeSkillQueueEntry(base, 0)).toBe(base);
    const multi = skills({ ...base, queue: [{ skillId: 'mining', targetLevel: 5 }, ...base.queue.slice(1)] });
    expect(removeSkillQueueEntry(multi, 0).queue[0]).toEqual({ skillId: 'mining', targetLevel: 3 });
  });

  it('drops entries whose prerequisites were removed', () => {
    const state = skills({ levels: { mining: 2 }, queue: [{ skillId: 'mining', targetLevel: 3 }, { skillId: 'astrogeology', targetLevel: 1 }, { skillId: 'trade', targetLevel: 1 }] });
    expect(removeSkillQueueEntry(state, 0).queue).toEqual([{ skillId: 'trade', targetLevel: 1 }]);
  });

  it('refuses moves that touch the training entry or break prerequisite order', () => {
    expect(moveSkillQueueEntry(base, 1, 0)).toBe(base);
    expect(moveSkillQueueEntry(base, 2, 1).queue.map(entry => entry.skillId)).toEqual(['mining', 'trade', 'astrogeology']);
    const chain = skills({ levels: { mining: 2 }, queue: [{ skillId: 'trade', targetLevel: 1 }, { skillId: 'mining', targetLevel: 3 }, { skillId: 'astrogeology', targetLevel: 1 }] });
    expect(moveSkillQueueEntry(chain, 2, 0)).toBe(chain);
  });

  it('leaves a valid queue untouched', () => {
    expect(pruneSkillQueue(base)).toBe(base);
  });
});
