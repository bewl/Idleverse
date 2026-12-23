import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import {
  choosePatrolTarget,
  computeFleetCombatRating,
  generateNpcGroupsForSystem,
  getAliveNpcGroupsInSystem,
  issuePatrolOrderInState,
  tickCombat,
} from '@/game/systems/combat/combat.logic';
import { NPC_FACTION_CONFIGS_BY_SECURITY, NPC_RESPAWN_HOURS, PATROL_ENGAGE_RATIO } from '@/game/systems/combat/combat.config';
import { selectLeads } from '@/game/selectors/leads';
import type { GameState, ShipInstance } from '@/types/game.types';
import type { NpcGroupDef } from '@/types/combat.types';

const FLEET = 'fleet-strike';
const NOW = 1_700_000_000_000;

function lowsecWithGroups(state: GameState): string {
  const system = generateGalaxy(state.galaxy.seed).find(s => s.security === 'lowsec' && generateNpcGroupsForSystem(state.galaxy.seed, s.id).length > 0);
  if (!system) throw new Error('no Dim space system with hostiles');
  return system.id;
}

function withFleet(hulls: string[], systemId = 'home'): GameState {
  const state = structuredClone(createInitialState());
  const starter = state.systems.fleet.ships['ship-starter'];
  const shipIds = hulls.map((hull, index) => {
    const id = `ship-strike-${index}`;
    const ship: ShipInstance = { ...structuredClone(starter), id, shipDefinitionId: hull, activity: 'idle', assignedBeltId: undefined, assignedPilotId: null, fleetId: FLEET, systemId, hullDamage: 0 };
    state.systems.fleet.ships[id] = ship;
    return id;
  });
  const template = state.systems.fleet.fleets['fleet-starter'];
  state.systems.fleet.fleets[FLEET] = {
    ...structuredClone(template),
    id: FLEET,
    name: 'Strike Group',
    shipIds,
    currentSystemId: systemId,
    commanderId: null,
    wings: [{ ...structuredClone(template.wings[0]), id: 'wing-strike', name: 'Strike Wing', type: 'combat', shipIds }],
  };
  state.galaxy.visitedSystems = { ...state.galaxy.visitedSystems, [systemId]: true };
  return state;
}

function group(strength: number): NpcGroupDef {
  return { id: `g-${strength}`, systemId: 'x', name: `Group ${strength}`, factionId: 'syndicate', strength, bounty: strength * 800, lootTable: [] };
}

describe('fleet combat rating', () => {
  it('sums hull ratings so three frigates rate 45 with no bonuses', () => {
    expect(computeFleetCombatRating(withFleet(['frigate', 'frigate', 'frigate']), FLEET)).toBeCloseTo(45);
  });

  it('applies corporation skill bonuses, counting class skills only for their class', () => {
    const state = withFleet(['frigate', 'destroyer']);
    state.modifiers = { ...state.modifiers, 'gunnery-bonus': 0.25, 'frigate-bonus': 0.2 };
    expect(computeFleetCombatRating(state, FLEET)).toBeCloseTo(15 * 1.45 + 30 * 1.25);
  });

  it("applies each pilot's own skills to the ship they fly", () => {
    const state = withFleet(['frigate']);
    const pilot = state.systems.fleet.pilots['pilot-0'];
    pilot.skills.levels = { frigate: 4, destroyer: 5 };
    state.systems.fleet.ships['ship-strike-0'].assignedPilotId = 'pilot-0';
    expect(computeFleetCombatRating(state, FLEET)).toBeCloseTo(15 * 1.2);
  });

  it("adds the commander's Combat Command bonus to the whole fleet", () => {
    const state = withFleet(['frigate', 'frigate']);
    state.systems.fleet.pilots['pilot-0'].commandSkills.levels = { 'combat-command': 2 };
    state.systems.fleet.fleets[FLEET].commanderId = 'pilot-0';
    expect(computeFleetCombatRating(state, FLEET)).toBeCloseTo(30 * 1.1);
  });

  it('counts damaged ships for less', () => {
    const state = withFleet(['frigate', 'frigate']);
    state.systems.fleet.ships['ship-strike-0'].hullDamage = 50;
    expect(computeFleetCombatRating(state, FLEET)).toBeCloseTo(22.5);
  });
});

describe('patrol targeting', () => {
  it('engages the strongest group the fleet beats by the patrol margin', () => {
    const groups = [group(20), group(40), group(60)];
    expect(choosePatrolTarget(40 * PATROL_ENGAGE_RATIO, groups)?.strength).toBe(40);
    expect(choosePatrolTarget(19, groups)).toBeNull();
  });

  it('holds fire when every group in the system is too strong', () => {
    const lowsec = lowsecWithGroups(withFleet(['frigate']));
    const weak = withFleet(['shuttle'], lowsec);
    weak.systems.fleet.fleets[FLEET].combatOrder = { type: 'patrol', lastCombatAt: 0 };
    weak.licences = { patrol: 1 };
    const groups = getAliveNpcGroupsInSystem(weak, lowsec, NOW);
    expect(Math.min(...groups.map(g => g.strength))).toBeGreaterThan(5 / PATROL_ENGAGE_RATIO);
    const after = tickCombat(weak, 30, NOW).newState;
    expect(after.systems.fleet.combatLog ?? []).toHaveLength(0);
    expect(after.systems.fleet.ships['ship-strike-0'].hullDamage).toBe(0);
  });

  it('wins against a beatable group, pays the bounty and starts its respawn on game time', () => {
    const base = withFleet(['frigate']);
    const lowsec = lowsecWithGroups(base);
    const state = withFleet(Array(12).fill('cruiser'), lowsec);
    state.systems.fleet.fleets[FLEET].combatOrder = { type: 'patrol', lastCombatAt: 0 };
    const creditsBefore = state.resources.credits ?? 0;
    const after = tickCombat(state, 30, NOW).newState;
    const entry = after.systems.fleet.combatLog?.[0];
    expect(entry?.victory).toBe(true);
    expect((after.resources.credits ?? 0) - creditsBefore).toBe(entry?.bountyEarned);
    const respawns = Object.values(after.galaxy.npcGroupStates).map(dead => dead.respawnAt);
    expect(respawns).toHaveLength(1);
    expect(respawns[0]).toBeGreaterThanOrEqual(NOW + NPC_RESPAWN_HOURS[0] * 3_600_000);
    expect(respawns[0]).toBeLessThanOrEqual(NOW + NPC_RESPAWN_HOURS[1] * 3_600_000);
  });
});

describe('combat orders', () => {
  it('lets the Patrols licence open patrol orders', () => {
    const base = withFleet(['frigate']);
    const state = withFleet(['frigate'], lowsecWithGroups(base));
    expect(issuePatrolOrderInState(state, FLEET)).toBeNull();
    state.licences = { ...state.licences, patrol: 1 };
    expect(issuePatrolOrderInState(state, FLEET)?.systems.fleet.fleets[FLEET].combatOrder?.type).toBe('patrol');
  });

  it('accepts a patrol for a system the fleet has yet to reach, but never in high security', () => {
    const state = withFleet(['frigate']);
    state.licences = { ...state.licences, patrol: 1 };
    expect(issuePatrolOrderInState(state, FLEET)).toBeNull();
    expect(issuePatrolOrderInState(state, FLEET, lowsecWithGroups(state))).not.toBeNull();
  });
});

describe('hostile groups', () => {
  it('leans toward the weak end of each range, so most low security systems hold a group a small fleet can beat', () => {
    const state = withFleet(['frigate']);
    const strengths = generateGalaxy(state.galaxy.seed)
      .filter(s => s.security === 'lowsec')
      .flatMap(s => generateNpcGroupsForSystem(state.galaxy.seed, s.id).map(g => g.strength));
    const [min, max] = NPC_FACTION_CONFIGS_BY_SECURITY.lowsec[0].strengthRange;
    const below = strengths.filter(value => value < (min + max) / 2).length;
    expect(strengths.length).toBeGreaterThan(10);
    expect(below / strengths.length).toBeGreaterThan(0.6);
  });
});

describe('patrol leads', () => {
  it('suggests a patrol to an idle fleet that can beat a group nearby', () => {
    const base = withFleet(['frigate']);
    const lowsec = lowsecWithGroups(base);
    const state = withFleet(Array(12).fill('cruiser'), lowsec);
    state.licences = { ...state.licences, patrol: 1 };
    const lead = selectLeads(state, generateGalaxy(state.galaxy.seed), new Set(), 50).find(candidate => candidate.kind === 'patrol');
    expect(lead?.fleetId).toBe(FLEET);
    expect(lead?.order).toMatchObject({ type: 'patrol', fleetId: FLEET });
    expect(lead?.payoff?.unit).toBe('isk');
  });

  it('suggests nothing to a fleet without the Patrols licence', () => {
    const base = withFleet(['frigate']);
    const state = withFleet(Array(12).fill('cruiser'), lowsecWithGroups(base));
    expect(selectLeads(state, generateGalaxy(state.galaxy.seed), new Set(), 50).some(lead => lead.kind === 'patrol')).toBe(false);
  });
});
