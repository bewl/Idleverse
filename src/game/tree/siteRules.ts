import type { Anomaly, AnomalyType, GameState, PlayerFleet } from '@/types/game.types';
import type { SystemSecurity } from '@/types/galaxy.types';
import { IDLE_REPAIR_RATE_PER_SEC } from '@/game/balance/constants';
import { PATROL_ENGAGE_RATIO } from '@/game/systems/combat/combat.config';
import { isKnownSpace } from '@/game/paths/signal.rules';
import { hasSkillsTaken, treeValue } from '@/game/tree/effects';
import type { TreeKey } from '@/game/tree/keys';
import { SMALL_FLEET } from '@/game/tree/route';
import { getOperationalFleetShipIds } from '@/game/systems/fleet/wings.logic';

/** <summary>The average hull damage, in percent, from which skills call a fleet hurt.</summary> */
export const HURT_AT = 20;
const FRESH_BELOW = 5;

const SCAN_KEYS: Readonly<Record<AnomalyType, TreeKey>> = { 'ore-pocket': 'scanOre', 'data-site': 'scanData', 'relic-site': 'scanRelic', 'combat-site': 'scanCombat', wormhole: 'scanWormhole' };
const LOOT_KEYS: Partial<Record<AnomalyType, TreeKey>> = { 'ore-pocket': 'lootOre', 'data-site': 'lootData', 'relic-site': 'lootRelic' };

/** <summary>What skills multiply the scan speed on one kind of signal by.</summary> */
export function signalScanRate(state: GameState, type: AnomalyType): number {
  return Math.max(0.1, 1 + treeValue(state, SCAN_KEYS[type]));
}

/** <summary>What skills about fleet size multiply a fleet's scan strength by.</summary> */
export function crewScanRate(state: GameState, ships: number): number {
  return Math.max(0.1, 1 + (ships === 1 ? treeValue(state, 'scanSolo') : treeValue(state, 'scanMany')) + (ships <= SMALL_FLEET ? treeValue(state, 'scanSmall') : 0));
}

/** <summary>The average hull damage of some ships, in percent.</summary> */
export function averageDamage(state: GameState, ids: readonly string[]): number {
  return ids.length === 0 ? 0 : ids.reduce((sum, id) => sum + (state.systems.fleet.ships[id]?.hullDamage ?? 0), 0) / ids.length;
}

/** <summary>What skills multiply the loot of an archive, ruin or ore pocket by.</summary>
 * <param name="site">The site, or only its kind and system for a forecast.</param>
 */
export function siteLootRate(state: GameState, fleet: PlayerFleet, site: Pick<Anomaly, 'type' | 'systemId'> & { id?: string }, security: SystemSecurity): number {
  const kind = LOOT_KEYS[site.type];
  if (!kind || !hasSkillsTaken(state)) return 1;
  const value = (key: TreeKey) => treeValue(state, key);
  const ids = getOperationalFleetShipIds(fleet);
  const damage = averageDamage(state, ids);
  const more = value('loot') + value(kind)
    + (security === 'nullsec' ? value('lootNull') : 0)
    + (ids.length === 1 ? value('lootSolo') : 0)
    + (ids.length <= SMALL_FLEET ? value('lootSmall') : 0)
    + (damage >= HURT_AT ? value('lootHurt') : 0)
    + (damage < FRESH_BELOW ? value('lootFresh') : 0);
  if (value(kind) <= -1) return 0;
  const chain = site.id?.startsWith('chain-') ? 1 + value('chainLoot') : 1;
  const known = site.systemId && isKnownSpace(state, site.systemId) ? 1 - value('knownPrice') : 1;
  return Math.max(0, 1 + more) * chain * known;
}

/** <summary>How much stronger than a site's guardians a fleet has to be to fight them.</summary> */
export function siteMargin(state: GameState): number {
  return PATROL_ENGAGE_RATIO - treeValue(state, 'margin');
}

/** <summary>Percent of its hull an idle ship repairs each second, with the corporation's skills.</summary> */
export function idleRepairRate(state: GameState): number {
  return IDLE_REPAIR_RATE_PER_SEC * (1 + treeValue(state, 'repair'));
}

/** <summary>True when a site has guardians a fleet must beat first.</summary> */
export function isGuarded(state: GameState, type: AnomalyType): boolean {
  return type === 'combat-site' || (type === 'relic-site' && treeValue(state, 'guardRelics') > 0);
}

/** <summary>True when skills keep the corporation's fleets away from guarded sites.</summary> */
export function avoidsGuards(state: GameState): boolean {
  return treeValue(state, 'ghost') > 0;
}
