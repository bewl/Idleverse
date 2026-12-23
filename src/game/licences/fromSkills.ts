import type { LicenceId, LicencesHeld } from '@/types/licence.types';

const FROM_SKILLS: Readonly<Record<LicenceId, ReadonlyArray<readonly [skillId: string, level: number]>>> = {
  'broker-seat': [['trade', 1]],
  'trade-routes': [['trade', 3], ['trade', 4], ['trade', 5]],
  'market-forecasts': [['market-intel', 1], ['market-intel', 3], ['market-intel', 5]],
  'corporation-intel': [1, 2, 3, 4, 5].map(level => ['competitor-analysis', level] as const),
  posts: [1, 2, 3, 4, 5].map(level => ['starbase-logistics', level] as const),
  factory: [['industry', 1]],
  refinery: [['reprocessing', 1]],
  electronics: [['electronics', 1]],
  'blueprint-lab': [['science', 1], ['science', 3], ['science', 5]],
  'tech-parts': [['advanced-industry', 1], ['advanced-industry', 2]],
  'rich-ores': [['astrogeology', 1]],
  'lowsec-ores': [['advanced-mining', 1], ['advanced-mining', 2]],
  'nullsec-ores': [['mining-barge', 1], ['astrogeology', 5]],
  frigates: [['frigate', 1], ['frigate', 3]],
  haulers: [['industrial', 1]],
  'mining-frigates': [['mining-frigate', 1]],
  destroyers: [['destroyer', 1], ['destroyer', 3]],
  cruisers: [['cruiser', 1]],
  exhumers: [['mining-barge', 4]],
  patrol: [['spaceship-command', 2]],
  raid: [['military-operations', 1]],
  scanning: [['astrometrics', 1]],
  'data-sites': [['hacking', 1]],
  'relic-sites': [['archaeology', 1]],
};

/**
 * <summary>The licences that open what a corporation had already opened with the skills it trained before there were licences.</summary>
 * <param name="levels">The corporation's skill levels from an older save.</param>
 * <returns>The steps held. A step counts when any later step of the same licence was reached, so nothing open is lost.</returns>
 */
export function licencesFromSkills(levels: Readonly<Record<string, number>>): LicencesHeld {
  const held: LicencesHeld = {};
  for (const [id, steps] of Object.entries(FROM_SKILLS) as Array<[LicenceId, ReadonlyArray<readonly [string, number]>]>) {
    const reached = steps.reduce((most, [skillId, level], index) => ((levels[skillId] ?? 0) >= level ? index + 1 : most), 0);
    if (reached > 0) held[id] = reached;
  }
  return held;
}
