import type { AnomalyType, GameState, SurveyReport } from '@/types/game.types';
import { DATACORE_IDS, RESOURCE_REGISTRY, formatCredits } from '@/game/resources/resourceRegistry';
import { isCharted } from '@/game/galaxy/charted';
import { getSystemById } from '@/game/galaxy/galaxy.gen';
import { hqPricer } from '@/game/selectors/hq';

/** <summary>Each kind of site as one and as many, in the middle of a sentence.</summary> */
export const SITE_WORDS: Record<AnomalyType, [string, string]> = {
  'ore-pocket': ['ore pocket', 'ore pockets'],
  'data-site': ['archive', 'archives'],
  'relic-site': ['ruin', 'ruins'],
  'combat-site': ['hideout', 'hideouts'],
  wormhole: ['wormhole', 'wormholes'],
};

function tally(types: readonly AnomalyType[]): Array<[AnomalyType, number]> {
  const counts = new Map<AnomalyType, number>();
  for (const type of types) counts.set(type, (counts.get(type) ?? 0) + 1);
  return [...counts];
}

function counted([type, count]: [AnomalyType, number]): string {
  return `${count} ${SITE_WORDS[type][count === 1 ? 0 : 1]}`;
}

/** <summary>Why a scanning fleet leaves a kind of site alone, such as "needs the Archives licence".</summary> */
export function siteNeeds(state: GameState, type: AnomalyType): string {
  if (type === 'data-site' && !state.unlocks['loot-data-sites']) return 'needs the Archives licence';
  if (type === 'relic-site' && !state.unlocks['loot-relic-sites']) return 'needs the Ruins licence';
  if (type === 'combat-site') return 'needs a stronger fleet';
  return type === 'wormhole' ? 'ready to fly through' : 'waiting';
}

/** <summary>What goods and marks a find gave and what that is worth at HQ prices, such as "+2 research cores, worth 2.2K mk". Empty when it gave nothing.</summary> */
export function findText(state: GameState, loot: Record<string, number>, credits: number): string {
  const goods = Object.entries(loot).filter(([, units]) => units > 0);
  if (goods.length === 0) return credits > 0 ? `+${formatCredits(credits)}` : '';
  const cores = goods.filter(([id]) => DATACORE_IDS.includes(id)).reduce((sum, [, units]) => sum + units, 0);
  const others = goods.filter(([id]) => !DATACORE_IDS.includes(id)).map(([id, units]) => `+${Math.round(units).toLocaleString()} ${RESOURCE_REGISTRY[id]?.name ?? id}`);
  const price = hqPricer(state);
  const worth = credits + goods.reduce((sum, [id, units]) => sum + units * price(id), 0);
  const parts = [...(cores > 0 ? [`+${cores} research core${cores === 1 ? '' : 's'}`] : []), ...others, ...(credits > 0 ? [`+${formatCredits(credits)}`] : [])];
  return `${parts.join(', ')}, worth ${formatCredits(Math.round(worth))}`;
}

/** <summary>The headline of a finished scan, such as "Firstlamp: 1 archive" or "Firstlamp: no signals".</summary> */
export function reportTitle(report: SurveyReport): string {
  const found = tally([...report.worked, ...report.left]);
  if (found.length > 0) return `${report.systemName}: ${found.map(counted).join(', ')}`;
  return `${report.systemName}: ${report.signals > 0 ? 'nothing left to scan' : 'no signals'}`;
}

/** <summary>What a finished scan gave, what was left behind and where the fleet goes next.</summary> */
export function reportBody(state: GameState, report: SurveyReport): string {
  const gained = findText(state, report.loot, report.credits);
  const left = tally(report.left).map(entry => `${counted(entry)} ${siteNeeds(state, entry[0])}`);
  const nextName = report.nextSystemId && isCharted(state.galaxy, report.nextSystemId) ? getSystemById(state.galaxy.seed, report.nextSystemId)?.name : null;
  const next = report.nextSystemId ? `Next: ${nextName ?? 'an uncharted system'}` : 'It waits there for fresh signals';
  return [gained ? `${report.fleetName}: ${gained}` : `${report.fleetName} is done there`, ...left, next].map(text => `${text}.`).join(' ');
}
