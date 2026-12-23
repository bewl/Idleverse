import type { FocusId } from '@/game/focus/focus.config';
import type { LicenceId, LicenceRequirement, LicencesHeld } from '@/types/licence.types';

/** <summary>The licences of one focus: what it starts with, which ones are cheaper for it and the order Next moves suggests them in.</summary> */
export interface FocusLicences {
  start: LicencesHeld;
  /** <summary>Licences that cost less while the corporation follows this focus.</summary> */
  own: readonly LicenceId[];
  plan: readonly LicenceRequirement[];
  /** <summary>The licence that opens this line of business to a corporation with another focus.</summary> */
  opener: LicenceRequirement;
}

const step = (id: LicenceId, at = 1): LicenceRequirement => ({ id, step: at });

/** <summary>The licences of every focus.</summary> */
export const FOCUS_LICENCES: Readonly<Record<FocusId, FocusLicences>> = {
  mercenary: {
    start: { patrol: 1, raid: 1, frigates: 1 },
    own: ['patrol', 'raid', 'frigates', 'destroyers', 'cruisers'],
    plan: [step('broker-seat'), step('destroyers'), step('cruisers'), step('frigates', 2), step('destroyers', 2)],
    opener: step('patrol'),
  },
  explorer: {
    start: { scanning: 1, 'data-sites': 1, frigates: 1 },
    own: ['scanning', 'data-sites', 'relic-sites', 'market-forecasts', 'frigates'],
    plan: [step('broker-seat'), step('relic-sites'), step('market-forecasts'), step('destroyers'), step('market-forecasts', 2), step('cruisers'), step('frigates', 2)],
    opener: step('scanning'),
  },
  trader: {
    start: { 'broker-seat': 1, 'trade-routes': 1, haulers: 1 },
    own: ['broker-seat', 'trade-routes', 'market-forecasts', 'corporation-intel', 'posts', 'haulers'],
    plan: [
      step('market-forecasts'), step('trade-routes', 2), step('corporation-intel'), step('posts'), step('market-forecasts', 2),
      step('corporation-intel', 2), step('posts', 2), step('trade-routes', 3), step('posts', 3), step('market-forecasts', 3),
    ],
    opener: step('trade-routes'),
  },
  industrialist: {
    start: { factory: 1, refinery: 1 },
    own: ['factory', 'refinery', 'electronics', 'blueprint-lab', 'tech-parts', 'rich-ores', 'lowsec-ores', 'nullsec-ores', 'mining-frigates', 'exhumers', 'haulers'],
    plan: [
      step('broker-seat'), step('haulers'), step('electronics'), step('blueprint-lab'), step('trade-routes'), step('rich-ores'), step('frigates'),
      step('mining-frigates'), step('destroyers'), step('cruisers'), step('blueprint-lab', 2), step('tech-parts'), step('frigates', 2),
      step('blueprint-lab', 3), step('tech-parts', 2),
    ],
    opener: step('factory'),
  },
};

/** <summary>The licences Next moves suggests to a corporation without a focus, in order.</summary> */
export const DEFAULT_LICENCE_PLAN: readonly LicenceRequirement[] = [
  step('broker-seat'), step('factory'), step('refinery'), step('haulers'), step('trade-routes'), step('frigates'), step('patrol'), step('scanning'), step('trade-routes', 2), step('trade-routes', 3),
];
