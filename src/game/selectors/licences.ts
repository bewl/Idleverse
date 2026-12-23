import type { GameState } from '@/types/game.types';
import type { LicenceId, LicenceRequirement } from '@/types/licence.types';
import type { LeadFact } from '@/game/selectors/leads';
import { NEW_CORP_BROKER_FEE } from '@/game/balance/constants';
import { corpFocuses } from '@/game/focus/focus.config';
import { LICENCES, LICENCE_GROUPS, LICENCE_IDS } from '@/game/licences/licences.config';
import { DEFAULT_LICENCE_PLAN, FOCUS_LICENCES } from '@/game/licences/focusLicences';
import { licenceName, licencePrice, licenceStep, meets, nextPlannedLicence } from '@/game/licences/licences.logic';
import { formatCredits } from '@/game/resources/resourceRegistry';
import { getMaxResearchSlots } from '@/game/systems/manufacturing/manufacturing.logic';
import { routeSlotsLeft } from '@/game/paths/supplyLines';
import { postCount, postSlots } from '@/game/systems/factions/posts';
import { routeSlots } from '@/game/tree/traderRules';
import { FORECAST_HOURS } from '@/game/selectors/marketEvents';

/** <summary>The most of the bank Next moves suggests spending on a licence.</summary> */
export const LICENCE_SPEND_SHARE = 0.25;

const CHANGES: Partial<Record<LicenceId, readonly [label: string, read: (state: GameState) => string]>> = {
  'broker-seat': ['Broker fee', state => `${licenceStep(state, 'broker-seat') > 0 ? 0 : Math.round(NEW_CORP_BROKER_FEE * 100)}%`],
  'trade-routes': ['Trade routes', state => `${routeSlots(state)}`],
  'market-forecasts': ['Forecast', state => `${FORECAST_HOURS[licenceStep(state, 'market-forecasts')]} h`],
  posts: ['Posts', state => `${licenceStep(state, 'posts')}`],
  'blueprint-lab': ['Lab jobs at once', state => `${licenceStep(state, 'blueprint-lab') > 0 ? getMaxResearchSlots(state) : 0}`],
};

/** <summary>A number the next step of a licence moves: what it is now and what it would be.</summary> */
export interface LicenceChange {
  label: string;
  now: string;
  after: string;
}

/** <summary>The number the next step of a licence moves, or null for a licence that only opens something.</summary> */
export function licenceChange(state: GameState, id: LicenceId): LicenceChange | null {
  const change = CHANGES[id];
  const step = licenceStep(state, id);
  if (!change || step >= LICENCES[id].steps.length) return null;
  const [label, read] = change;
  return { label, now: read(state), after: read({ ...state, licences: { ...state.licences, [id]: step + 1 } }) };
}

/** <summary>One licence on the Licences screen: how far it is held and what its next step costs and opens.</summary> */
export interface LicenceRow {
  id: LicenceId;
  name: string;
  held: number;
  steps: ReadonlyArray<{ opens: string; held: boolean }>;
  /** <summary>The price of the next step in marks, or null when every step is held.</summary> */
  price: number | null;
  /** <summary>The price before the reduction for a focus, when there is one.</summary> */
  fullPrice: number | null;
  affordable: boolean;
  change: LicenceChange | null;
  /** <summary>True when a focus of the corporation has this step next on its plan.</summary> */
  suggested: boolean;
}

/** <summary>Every licence as the Licences screen shows it, under its headings.</summary> */
export function licenceRows(state: GameState): Array<{ group: string; label: string; rows: LicenceRow[] }> {
  const credits = state.resources.credits ?? 0;
  const planned = new Set(plannedLicences(state).map(next => next.id));
  return LICENCE_GROUPS.map(([group, label]) => ({
    group,
    label,
    rows: LICENCE_IDS.filter(id => LICENCES[id].group === group).map(id => {
      const definition = LICENCES[id];
      const held = licenceStep(state, id);
      const price = licencePrice(state, id);
      const full = definition.steps[held]?.price ?? null;
      return {
        id,
        name: definition.name,
        held,
        steps: definition.steps.map((step, index) => ({ opens: step.opens, held: index < held })),
        price,
        fullPrice: price !== null && full !== null && full > price ? full : null,
        affordable: price !== null && credits >= price,
        change: licenceChange(state, id),
        suggested: planned.has(id),
      };
    }),
  }));
}

const ROOM_LEFT: Partial<Record<LicenceId, (state: GameState) => boolean>> = {
  'trade-routes': state => routeSlotsLeft(state) > 0,
  posts: state => postCount(state) < postSlots(state),
};

/** <summary>True when the steps held of a licence for more of something are still not all in use, so the next step would open nothing new.</summary> */
function hasRoomLeft(state: GameState, id: LicenceId): boolean {
  return licenceStep(state, id) > 0 && (ROOM_LEFT[id]?.(state) ?? false);
}

/** <summary>The next licence on the plan of each focus the corporation follows, or on the plan for corporations without one. More trade routes or posts wait until those the corporation can have are in use.</summary> */
export function plannedLicences(state: GameState): LicenceRequirement[] {
  const focuses = corpFocuses(state.corp);
  const skip = (id: LicenceId) => hasRoomLeft(state, id);
  const next = focuses.length > 0
    ? focuses.map(focus => nextPlannedLicence(state, focus, skip))
    : [DEFAULT_LICENCE_PLAN.find(wanted => !meets(state, wanted) && !skip(wanted.id)) ?? null];
  return next.filter((licence): licence is LicenceRequirement => licence !== null);
}

/** <summary>A licence up to this price may take half the bank, so a corporation that has just started gets its first ones.</summary> */
export const CHEAP_LICENCE = 10_000;

/** <summary>True when buying the next step of a licence leaves the corporation enough marks to keep working.</summary> */
export function withinLicenceBudget(state: GameState, id: LicenceId): boolean {
  const price = licencePrice(state, id);
  if (price === null) return false;
  return price <= (state.resources.credits ?? 0) * (price <= CHEAP_LICENCE ? 0.5 : LICENCE_SPEND_SHARE);
}

/** <summary>The licence worth buying next: the cheapest of those next on the corporation's plans, or null when every plan is finished.</summary> */
export function suggestLicence(state: GameState): (LicenceRequirement & { price: number }) | null {
  return plannedLicences(state)
    .map(licence => ({ ...licence, price: licencePrice(state, licence.id) ?? 0 }))
    .sort((a, b) => a.price - b.price)[0] ?? null;
}

/** <summary>What a licence step costs, leaves in the bank and changes, for its suggestion card.</summary> */
export function licenceFacts(state: GameState, id: LicenceId): LeadFact[] {
  const price = licencePrice(state, id) ?? 0;
  const change = licenceChange(state, id);
  return [
    { label: 'Price', value: formatCredits(price) },
    { label: 'Left in the bank', value: formatCredits(Math.floor((state.resources.credits ?? 0) - price)) },
    ...(change ? [{ label: change.label, value: `${change.now} → ${change.after}` }] : []),
  ];
}

/** <summary>How a missing licence is named on a locked action, such as Needs the Trade routes licence.</summary> */
export function needsLicence(licence: LicenceRequirement): string {
  return `Needs the ${licenceName(licence)} licence`;
}

/** <summary>What the steps of every focus open at founding, in one line each.</summary> */
export function startLicences(focus: keyof typeof FOCUS_LICENCES): LicenceRequirement[] {
  return (Object.entries(FOCUS_LICENCES[focus].start) as Array<[LicenceId, number]>).map(([id, step]) => ({ id, step }));
}
