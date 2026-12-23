import { noteEvents, noteIsk } from '@/game/history/ledger';
import type { GameState } from '@/types/game.types';
import type { LicenceId, LicenceRequirement, LicencesHeld } from '@/types/licence.types';
import { FOCUS_IDS, corpFocuses, type FocusId } from '@/game/focus/focus.config';
import { FOCUS_LICENCES } from '@/game/licences/focusLicences';
import { FOCUS_LICENCE_DISCOUNT, LICENCES, LICENCE_IDS } from '@/game/licences/licences.config';

/** <summary>How many steps of a licence the corporation holds.</summary> */
export function licenceStep(state: Pick<GameState, 'licences'>, id: LicenceId): number {
  return state.licences?.[id] ?? 0;
}

/** <summary>True when the corporation holds a licence, up to the step asked for.</summary> */
export function holds(state: Pick<GameState, 'licences'>, id: LicenceId, step = 1): boolean {
  return licenceStep(state, id) >= step;
}

/** <summary>True when nothing is asked for or the corporation holds it.</summary> */
export function meets(state: Pick<GameState, 'licences'>, required: LicenceRequirement | undefined): boolean {
  return !required || holds(state, required.id, required.step);
}

/** <summary>A licence's name, with the step number when it has more than one.</summary> */
export function licenceName({ id, step }: LicenceRequirement): string {
  const { name, steps } = LICENCES[id];
  return steps.length > 1 ? `${name} ${step}` : name;
}

/**
 * <summary>What the next step of a licence costs the corporation, less for the licences of its focuses.</summary>
 * <returns>Whole marks, or null when every step is held.</returns>
 */
export function licencePrice(state: Pick<GameState, 'licences' | 'corp'>, id: LicenceId): number | null {
  const next = LICENCES[id].steps[licenceStep(state, id)];
  if (!next) return null;
  const own = corpFocuses(state.corp).some(focus => FOCUS_LICENCES[focus].own.includes(id));
  return Math.round(next.price * (own ? 1 - FOCUS_LICENCE_DISCOUNT : 1));
}

/** <summary>The unlock keys a set of licences gives.</summary> */
export function licenceUnlocks(held: LicencesHeld): Record<string, boolean> {
  const unlocks: Record<string, boolean> = {};
  for (const id of LICENCE_IDS) {
    for (const step of LICENCES[id].steps.slice(0, held[id] ?? 0)) for (const key of step.unlocks ?? []) unlocks[key] = true;
  }
  return unlocks;
}

/**
 * <summary>Buys the next step of a licence. What it opens is open at once.</summary>
 * <returns>The new state, or null when every step is held or the corporation can't pay.</returns>
 */
export function buyLicence(state: GameState, id: LicenceId): GameState | null {
  const price = licencePrice(state, id);
  const credits = state.resources.credits ?? 0;
  if (price === null || credits < price) return null;
  const licences = { ...state.licences, [id]: licenceStep(state, id) + 1 };
  const bought = { ...state, licences, resources: { ...state.resources, credits: credits - price }, unlocks: { ...state.unlocks, ...licenceUnlocks(licences) } };
  return noteEvents(noteIsk(bought, 'licences', -price), [{ at: state.lastUpdatedAt, kind: 'licence', tone: 'good', title: `Bought the ${licenceName({ id, step: licenceStep(bought, id) })} licence` }]);
}

/**
 * <summary>The next licence step on a focus's plan, those it starts with first, or null when the plan is finished.</summary>
 * <param name="state">The game state.</param>
 * <param name="focus">The focus.</param>
 * <param name="skip">True for licences to pass over for now.</param>
 */
export function nextPlannedLicence(state: Pick<GameState, 'licences'>, focus: FocusId, skip: (id: LicenceId) => boolean = () => false): LicenceRequirement | null {
  const { start, opener, plan } = FOCUS_LICENCES[focus];
  const basics = (Object.entries(start) as Array<[LicenceId, number]>).map(([id, step]) => ({ id, step }));
  const next = [opener, ...basics, ...plan].find(wanted => !meets(state, wanted) && !skip(wanted.id));
  return next ? { id: next.id, step: licenceStep(state, next.id) + 1 } : null;
}

/**
 * <summary>The licence that would open another focus's line of business to this corporation.</summary>
 * <param name="state">The game state.</param>
 * <param name="own">The focuses the corporation follows, which are skipped.</param>
 * <returns>The first other focus that is not open yet with its licence, or null when every one is open.</returns>
 */
export function nextOpenerLicence(state: Pick<GameState, 'licences'>, own: readonly FocusId[]): { focus: FocusId; licence: LicenceRequirement } | null {
  const focus = FOCUS_IDS.find(id => !own.includes(id) && !meets(state, FOCUS_LICENCES[id].opener));
  return focus ? { focus, licence: FOCUS_LICENCES[focus].opener } : null;
}
