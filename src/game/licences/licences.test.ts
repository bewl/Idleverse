import { describe, expect, it } from 'vitest';
import { FOCUS_IDS } from '@/game/focus/focus.config';
import { FOCUS_LICENCES } from '@/game/licences/focusLicences';
import { licencesFromSkills } from '@/game/licences/fromSkills';
import { LICENCES, LICENCE_GROUPS, LICENCE_IDS } from '@/game/licences/licences.config';
import { buyLicence, holds, licenceName, licencePrice, licenceUnlocks, nextOpenerLicence, nextPlannedLicence } from '@/game/licences/licences.logic';
import { createInitialState } from '@/stores/initialState';
import type { FocusId } from '@/game/focus/focus.config';
import type { GameState } from '@/types/game.types';
import type { LicencesHeld } from '@/types/licence.types';

function corporation(licences: LicencesHeld, credits = 0, focus?: FocusId): GameState {
  const state = createInitialState();
  return { ...state, corp: { ...state.corp, focus }, licences, resources: { ...state.resources, credits } };
}

describe('licences', () => {
  it('has steps that never get cheaper, each under a heading', () => {
    const groups = new Set(LICENCE_GROUPS.map(([group]) => group));
    for (const { id, steps, group } of Object.values(LICENCES)) {
      expect(groups.has(group), id).toBe(true);
      steps.forEach((step, index) => { if (index > 0) expect(step.price, id).toBeGreaterThan(steps[index - 1].price); });
    }
  });

  it('takes the price and opens the licence at once', () => {
    const next = buyLicence(corporation({}, 6_000), 'factory')!;
    expect(next.resources.credits).toBe(1_000);
    expect(holds(next, 'factory')).toBe(true);
    expect(next.unlocks['system-manufacturing']).toBe(true);
  });

  it('refuses a licence the corporation cannot pay for or already holds in full', () => {
    expect(buyLicence(corporation({}, 4_999), 'factory')).toBeNull();
    expect(buyLicence(corporation({ factory: 1 }, 1e9), 'factory')).toBeNull();
  });

  it('is cheaper for a focus it belongs to', () => {
    expect(licencePrice(corporation({}), 'destroyers')).toBe(60_000);
    expect(licencePrice(corporation({}, 0, 'mercenary'), 'destroyers')).toBe(48_000);
    expect(licencePrice(corporation({}, 0, 'trader'), 'destroyers')).toBe(60_000);
  });

  it('numbers the steps only when there are several', () => {
    expect(licenceName({ id: 'factory', step: 1 })).toBe('Factory');
    expect(licenceName({ id: 'trade-routes', step: 2 })).toBe('Trade routes 2');
  });

  it.each(FOCUS_IDS)('has a plan for the %s that can be bought step by step to the end', focus => {
    let state = corporation(FOCUS_LICENCES[focus].start, 1e12, focus);
    for (const wanted of FOCUS_LICENCES[focus].plan) {
      expect(LICENCES[wanted.id].steps.length).toBeGreaterThanOrEqual(wanted.step);
      expect(nextPlannedLicence(state, focus)).toEqual(wanted);
      state = buyLicence(state, wanted.id)!;
    }
    expect(nextPlannedLicence(state, focus)).toBeNull();
  });

  it.each(FOCUS_IDS)('starts the %s with its own line of business open', focus => {
    const state = corporation(FOCUS_LICENCES[focus].start);
    const { opener } = FOCUS_LICENCES[focus];
    expect(holds(state, opener.id, opener.step)).toBe(true);
    expect(nextOpenerLicence(state, [focus])?.focus).not.toBe(focus);
  });

  it('opens from old skills what they had opened, and nothing from none', () => {
    expect(licencesFromSkills({})).toEqual({});
    expect(licencesFromSkills({ trade: 4, industry: 2, frigate: 2, 'market-intel': 5 })).toEqual({ 'broker-seat': 1, 'trade-routes': 2, factory: 1, frigates: 1, 'market-forecasts': 3 });
    const everything = licencesFromSkills(new Proxy({}, { get: () => 5 }));
    for (const id of LICENCE_IDS) expect(everything[id], id).toBe(LICENCES[id].steps.length);
  });

  it('gives every unlock key of the steps held and no other', () => {
    expect(licenceUnlocks({ scanning: 1, raid: 1 })).toEqual({ 'system-exploration': true, 'combat-raid': true });
  });
});
