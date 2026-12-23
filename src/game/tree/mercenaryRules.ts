import type { GameState, PlayerFleet } from '@/types/game.types';
import type { NpcGroupDef } from '@/types/combat.types';
import type { StarSystem } from '@/types/galaxy.types';
import { PATROL_ENGAGE_RATIO, PATROL_REGROUP_SECONDS } from '@/game/systems/combat/combat.config';
import { getOperationalFleetShipIds } from '@/game/systems/fleet/wings.logic';
import { baseSystemId, hopsFrom } from '@/game/paths/places';
import { hasSkillsTaken, treeValue } from '@/game/tree/effects';
import type { TreeKey } from '@/game/tree/keys';
import { SMALL_FLEET } from '@/game/tree/route';
import { HURT_AT, averageDamage } from '@/game/tree/siteRules';

/** <summary>How many jumps from HQ skills about home space reach.</summary> */
export const HOME_JUMPS = 5;

/** <summary>The strength from which skills call a pirate group strong.</summary> */
export const STRONG_GROUP = 100;

/** <summary>The most wins in a row a fleet's streak counts.</summary> */
export const STREAK_CAP = 20;

/** <summary>The most beaten leaders skills about renown count.</summary> */
export const RENOWN_CAP = 5;

/** <summary>Hull damage in percent below which ships never repair with the skill that says so.</summary> */
export const SCAR_DAMAGE = 25;

/** <summary>How much stronger than pirates fleets and guards have to be to fight them.</summary> */
export function engageRatio(state: GameState): number {
  return PATROL_ENGAGE_RATIO - treeValue(state, 'dare');
}

function nearHome(state: GameState, systemId: string): boolean {
  return (hopsFrom(state.galaxy.seed, baseSystemId(state)).get(systemId) ?? Infinity) <= HOME_JUMPS;
}

function isSmall(fleet: PlayerFleet): boolean {
  return getOperationalFleetShipIds(fleet).length <= SMALL_FLEET;
}

/** <summary>How long a patrol regroups after a fight, in game seconds.</summary> */
export function regroupSeconds(state: GameState, fleet: PlayerFleet): number {
  if (!hasSkillsTaken(state)) return PATROL_REGROUP_SECONDS;
  const home = treeValue(state, 'regroupHome');
  return PATROL_REGROUP_SECONDS * (1 - treeValue(state, 'regroup')) * (1 - (isSmall(fleet) ? treeValue(state, 'regroupSmall') : 0)) * (1 - (home !== 0 && nearHome(state, fleet.currentSystemId) ? home : 0));
}

const downs = new WeakMap<object, readonly number[]>();

/** <summary>How many named leaders were beaten in the last 24 hours, which is as long as they stay on record as beaten.</summary> */
function leadersDown(state: GameState, nowMs: number): number {
  const { npcGroupStates } = state.galaxy;
  let until = downs.get(npcGroupStates);
  if (!until) downs.set(npcGroupStates, until = Object.entries(npcGroupStates).filter(([id]) => id.startsWith('lead-')).map(([, entry]) => entry.respawnAt));
  return until.filter(at => at > nowMs).length;
}

/** <summary>The pirate groups of a system with the bounties the corporation's skills make them pay.</summary> */
export function withSkilledBounties(state: GameState, system: StarSystem, groups: NpcGroupDef[], nowMs: number): NpcGroupDef[] {
  if (groups.length === 0 || !hasSkillsTaken(state)) return groups;
  const value = (key: TreeKey) => treeValue(state, key);
  const renown = value('renown');
  const home = value('bountyHome');
  const rate = 1 + value('bounty') + (system.security === 'nullsec' ? value('bountyNull') : 0) + (home !== 0 && nearHome(state, system.id) ? home : 0) + (renown === 0 ? 0 : renown * Math.min(RENOWN_CAP, leadersDown(state, nowMs)));
  const strong = value('bountyStrong');
  return rate === 1 && strong === 0 ? groups : groups.map(group => ({ ...group, bounty: Math.round(group.bounty * Math.max(0, rate + (group.strength >= STRONG_GROUP ? strong : 0))) }));
}

/** <summary>True while a fleet is the guard of a protection contract.</summary> */
function isGuarding(state: GameState, fleetId: string): boolean {
  return (state.paths?.contracts ?? []).some(contract => contract.kind === 'protect' && contract.fleetId === fleetId);
}

/**
 * <summary>The bounty a fleet gets for beating a pirate group or named leader on a patrol or hunt.</summary>
 * <param name="rating">The fleet's combat rating when the fight starts.</param>
 */
export function patrolBounty(state: GameState, fleet: PlayerFleet, group: NpcGroupDef, rating: number): number {
  if (!hasSkillsTaken(state)) return group.bounty;
  const value = (key: TreeKey) => treeValue(state, key);
  const more = (isSmall(fleet) ? value('bountySmall') : 0)
    + (averageDamage(state, getOperationalFleetShipIds(fleet)) >= HURT_AT ? value('bountyHurt') : 0)
    + (group.strength > rating ? value('bountyUnderdog') : 0)
    + (isGuarding(state, fleet.id) ? value('bountyGuard') : 0)
    + value('bountyStreak') * Math.min(STREAK_CAP, fleet.winStreak ?? 0);
  return Math.round(group.bounty * Math.max(0, 1 + more));
}

/** <summary>What skills about crews and damage add to a fleet's combat strength, as a share.</summary> */
export function crewStrength(state: GameState, fleet: PlayerFleet): number {
  if (!hasSkillsTaken(state)) return 0;
  const ids = getOperationalFleetShipIds(fleet);
  return (ids.length <= SMALL_FLEET ? treeValue(state, 'ratingSmall') : treeValue(state, 'ratingMany'))
    + (ids.length === 1 ? treeValue(state, 'ratingSolo') : 0)
    + (treeValue(state, 'ratingHurt') !== 0 && averageDamage(state, ids) >= HURT_AT ? treeValue(state, 'ratingHurt') : 0);
}

/** <summary>What skills multiply how often and how much a beaten group drops by. Site guardians have rules of their own.</summary> */
export function spoilsRates(state: GameState, group: NpcGroupDef): { chance: number; size: number; morphite: number; prize: number } {
  if (group.id.startsWith('site-')) return { chance: 1, size: 1, morphite: 0, prize: 0 };
  if (treeValue(state, 'noSpoils') > 0) return { chance: 0, size: 0, morphite: 0, prize: 0 };
  return { chance: Math.max(0, 1 + treeValue(state, 'spoils')), size: Math.max(0, 1 + treeValue(state, 'spoilsSize')), morphite: treeValue(state, 'fightMorphite'), prize: treeValue(state, 'prize') };
}

/** <summary>Goods multiplied by a rate, with parts of a unit left to chance so that single units grow too.</summary> */
export function scaleGoods(goods: Record<string, number>, rate: number, rng: () => number): Record<string, number> {
  return rate === 1 ? { ...goods } : Object.fromEntries(Object.entries(goods).map(([id, units]) => [id, Math.floor(units * rate + rng())]).filter(([, units]) => (units as number) > 0));
}

/** <summary>What skills multiply the hull damage of fights with pirates by.</summary> */
export function fightDamageRate(state: GameState): number {
  return 1 - treeValue(state, 'fightDamage');
}

/** <summary>What skills add to the speed of a fleet on patrol or hunting a named leader, as a share.</summary> */
export function warSpeed(state: GameState, fleet: PlayerFleet): number {
  if (fleet.combatOrder?.type === 'patrol') return treeValue(state, 'speedPatrol');
  return fleet.combatOrder?.targetGroupId?.startsWith('lead-') ? treeValue(state, 'speedHunt') : 0;
}

/** <summary>The terms of protection contracts offered now, against ordinary ones.</summary> */
export function guardTerms(state: GameState): { pay: number; bonusHours: number; hours: number; rating: number; offers: number; key: string } {
  const terms = { pay: 1 + treeValue(state, 'guardPay'), bonusHours: treeValue(state, 'guardBonus'), hours: 1 - treeValue(state, 'guardShort'), rating: 1 - treeValue(state, 'guardRating'), offers: treeValue(state, 'guardOffers') };
  return { ...terms, key: [...Object.values(terms), treeValue(state, 'moreGroups')].join() };
}
