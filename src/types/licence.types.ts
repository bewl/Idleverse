/** <summary>Every licence a corporation can buy.</summary> */
export type LicenceId =
  | 'broker-seat' | 'trade-routes' | 'market-forecasts' | 'corporation-intel' | 'posts'
  | 'factory' | 'refinery' | 'electronics' | 'blueprint-lab' | 'tech-parts'
  | 'rich-ores' | 'lowsec-ores' | 'nullsec-ores'
  | 'frigates' | 'haulers' | 'mining-frigates' | 'destroyers' | 'cruisers' | 'exhumers'
  | 'patrol' | 'raid'
  | 'scanning' | 'data-sites' | 'relic-sites';

/** <summary>What something in the game asks for: a licence and the step of it.</summary> */
export interface LicenceRequirement {
  id: LicenceId;
  step: number;
}

/** <summary>How many steps of each licence a corporation holds; a licence that is missing is not held.</summary> */
export type LicencesHeld = Partial<Record<LicenceId, number>>;
