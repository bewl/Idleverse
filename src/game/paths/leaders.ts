import type { GameState, PlayerFleet } from '@/types/game.types';
import type { NpcGroupDef } from '@/types/combat.types';
import type { StarSystem } from '@/types/galaxy.types';
import { NPC_FACTION_CONFIGS_BY_SECURITY, WAR_STRENGTH_SCALE } from '@/game/systems/combat/combat.config';
import { randInt, randPick, rngFor } from '@/game/utils/prng';
import { regionHasStep } from '@/game/paths/charter.rules';
import { baseSystemId, hopsFrom, regionMap, systemOf } from '@/game/paths/places';
import { rankOpens } from '@/game/paths/ranks';
import { treeValue } from '@/game/tree/effects';

/** <summary>How long a leader stays in a region before another takes over, in hours.</summary> */
export const LEADER_STAY_HOURS = 12;

/** <summary>How long a leader stays in one system, in hours.</summary> */
export const LEADER_MOVE_HOURS = 3;

/** <summary>Bounty on a leader for each point of strength. Ordinary groups pay 200 to 350.</summary> */
export const LEADER_BOUNTY = 900;

const HOUR_MS = 3_600_000;
const ID_PREFIX = 'lead-';
const HAUNTS = 8;
const NEAR_HQ = 30;
const FIRST_NAMES = ['Marrow', 'Isolde', 'Corvin', 'Tamsin', 'Dray', 'Oriel', 'Hask', 'Venna', 'Sorrel', 'Kestrin', 'Bram', 'Yarrow'];
const LAST_NAMES = ['Vane', 'Quill', 'Ashgrave', 'Thorn', 'Merrow', 'Locke', 'Ravel', 'Stroud', 'Cinder', 'Hollis'];
const CREWS = ['Ninefold Crew', 'Gallows Wing', 'Pale Harriers', 'Rust Choir', 'Lantern Eaters', 'Broken Oath', 'Saltblood Pack', 'Long Knives'];

/** <summary>A named pirate leader: who, how strong, what the head is worth, where now and where next.</summary> */
export interface Leader extends NpcGroupDef {
  regionIndex: number;
  crew: string;
  /** <summary>When the leader flies to the next system.</summary> */
  movesAt: number;
  /** <summary>When the leader leaves the region for good.</summary> */
  leavesAt: number;
  /** <summary>The leader's partner under Open war, by id.</summary> */
  partnerId?: string;
}

/** <summary>True for the id of a named leader.</summary> */
export function isLeaderId(id: string | undefined): boolean {
  return !!id && id.startsWith(ID_PREFIX);
}

/** <summary>The Dim space and Dark systems of a region where its leaders and strongholds turn up: the ones nearest HQ in HQ's own region, all of them elsewhere.</summary> */
export function pirateGround(seed: number, regionIndex: number, baseId: string): readonly StarSystem[] {
  const pirateSpace = (regionMap(seed).get(regionIndex) ?? []).filter(system => system.security !== 'highsec');
  if (systemOf(seed, baseId)?.regionIndex !== regionIndex) return pirateSpace;
  const hops = hopsFrom(seed, baseId);
  return [...pirateSpace].sort((a, b) => (hops.get(a.id) ?? Infinity) - (hops.get(b.id) ?? Infinity)).slice(0, NEAR_HQ);
}

const haunts = new Map<string, readonly string[]>();

function hauntsOf(seed: number, regionIndex: number, index: number, stay: number, baseId: string): readonly string[] {
  const key = [seed, regionIndex, index, stay, baseId].join('|');
  const known = haunts.get(key);
  if (known) return known;
  const pool = pirateGround(seed, regionIndex, baseId);
  const rng = rngFor(seed, `leader-${key}`);
  const centre = pool.length > 0 ? pool[Math.floor(rng() * pool.length)] : null;
  const list = centre
    ? [...pool].sort((a, b) => Math.hypot(a.x - centre.x, a.y - centre.y) - Math.hypot(b.x - centre.x, b.y - centre.y)).slice(0, HAUNTS).map(system => system.id)
    : [];
  if (haunts.size > 400) haunts.clear();
  haunts.set(key, list);
  return list;
}

const casts = new Map<string, readonly Leader[]>();

/** <summary>The leaders in a region at a moment, beaten ones included. None until the Mercenary rank opens them, and none in regions that are all high security.</summary> */
export function leadersInRegion(state: GameState, regionIndex: number, nowMs: number = state.lastUpdatedAt): readonly Leader[] {
  if (!rankOpens(state, 'leaders')) return [];
  const { seed } = state.galaxy;
  const count = (regionHasStep(state, regionIndex, 'war', 2) ? 3 : 1) + treeValue(state, 'leaderCount');
  const paired = regionHasStep(state, regionIndex, 'war', 5);
  const scale = regionHasStep(state, regionIndex, 'war', 3) ? WAR_STRENGTH_SCALE : 1;
  const baseId = baseSystemId(state);
  const stay = Math.floor(nowMs / (LEADER_STAY_HOURS * HOUR_MS));
  const move = Math.floor(nowMs / (LEADER_MOVE_HOURS * HOUR_MS));
  const [richer, weaker, laden, morphite] = (['leaderBounty', 'leaderWeak', 'leaderLoot', 'leaderMorphite'] as const).map(entry => treeValue(state, entry));
  const key = [seed, regionIndex, count, paired, scale, baseId, move, richer, weaker, laden, morphite].join('|');
  const known = casts.get(key);
  if (known) return known;
  const list: Leader[] = [];
  for (let index = 0; index < count; index++) {
    const places = hauntsOf(seed, regionIndex, index, stay, baseId);
    if (places.length === 0) break;
    const systemId = places[Math.floor(rngFor(seed, `leader-at-${regionIndex}-${index}-${move}`)() * places.length)];
    const security = systemOf(seed, systemId)?.security === 'nullsec' ? 'nullsec' : 'lowsec';
    const bases = paired ? ['', '-b'] : [''];
    for (const suffix of bases) {
      const id = `${ID_PREFIX}${regionIndex}-${index}-${stay}${suffix}`;
      const rng = rngFor(seed, id);
      const config = randPick(rng, NPC_FACTION_CONFIGS_BY_SECURITY[security]);
      const strength = Math.round((90 + 360 * Math.pow(rng(), 1.5)) * scale);
      list.push({
        id,
        systemId,
        regionIndex,
        name: `${randPick(rng, FIRST_NAMES)} ${randPick(rng, LAST_NAMES)}`,
        crew: randPick(rng, CREWS),
        factionId: config.factionId,
        strength: Math.max(1, Math.round(strength * (1 - weaker))),
        bounty: Math.round(strength * LEADER_BOUNTY * Math.max(0, 1 + richer)),
        lootTable: [
          ...config.lootTable.map(entry => ({ ...entry, chance: Math.min(1, entry.chance * 1.5), minQty: Math.round(entry.maxQty * (1 + laden)), maxQty: Math.round(entry.maxQty * randInt(rng, 2, 3) * (1 + laden)) })),
          ...(morphite > 0 ? [{ resourceId: 'morphite', chance: 1, minQty: morphite, maxQty: morphite }] : []),
        ],
        movesAt: Math.min((move + 1) * LEADER_MOVE_HOURS, (stay + 1) * LEADER_STAY_HOURS) * HOUR_MS,
        leavesAt: (stay + 1) * LEADER_STAY_HOURS * HOUR_MS,
        ...(paired ? { partnerId: `${ID_PREFIX}${regionIndex}-${index}-${stay}${suffix ? '' : '-b'}` } : {}),
      });
    }
  }
  if (casts.size > 400) casts.clear();
  casts.set(key, list);
  return list;
}

/** <summary>The leaders in a region who have not been beaten.</summary> */
export function freeLeaders(state: GameState, regionIndex: number, nowMs: number = state.lastUpdatedAt): readonly Leader[] {
  return leadersInRegion(state, regionIndex, nowMs).filter(leader => !state.galaxy.npcGroupStates[leader.id]);
}

/** <summary>The leaders in one system who have not been beaten.</summary> */
export function leadersInSystem(state: GameState, systemId: string, nowMs: number): readonly Leader[] {
  if (!rankOpens(state, 'leaders')) return [];
  const system = systemOf(state.galaxy.seed, systemId);
  return system && system.security !== 'highsec' ? freeLeaders(state, system.regionIndex, nowMs).filter(leader => leader.systemId === systemId) : [];
}

/** <summary>A leader by id while still at large, or null.</summary> */
export function leaderById(state: GameState, id: string | undefined, nowMs: number = state.lastUpdatedAt): Leader | null {
  if (!id || !isLeaderId(id)) return null;
  return freeLeaders(state, Number(id.slice(ID_PREFIX.length).split('-')[0]), nowMs).find(leader => leader.id === id) ?? null;
}

/** <summary>Where a fleet hunting a leader should fly next, 'over' when the leader is beaten or gone, or null when it is already there.</summary> */
export function huntStop(state: GameState, fleet: PlayerFleet, nowMs: number): string | 'over' | null {
  const target = fleet.combatOrder?.targetGroupId;
  if (!isLeaderId(target)) return null;
  const leader = leaderById(state, target, nowMs);
  if (!leader) return 'over';
  return leader.systemId === fleet.currentSystemId ? null : leader.systemId;
}
