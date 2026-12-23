import { describe, expect, it } from 'vitest';
import { afterHours, firstFleet, rankedCorp, withCruisers } from '@/game/paths/testing';
import { LEADER_BOUNTY, freeLeaders, leaderById, leadersInRegion } from '@/game/paths/leaders';
import { assaultHours, assaultRound, assaultStronghold, strongholdById, strongholdIn, strongholdWorth } from '@/game/paths/strongholds';
import { computeFleetCombatRating, getAliveNpcGroupsInSystem, huntLeaderInState } from '@/game/systems/combat/combat.logic';
import { baseSystemId, systemOf } from '@/game/paths/places';
import { pathCount, pathsOf } from '@/game/paths/ranks';

const merc = (rank: number) => rankedCorp('mercenary', { mercenary: rank });
const homeRegion = (state: ReturnType<typeof merc>) => systemOf(state.galaxy.seed, baseSystemId(state))!.regionIndex;

describe('named leaders', () => {
  it('appear from rank 2, one to a region, and count among the groups where they are', () => {
    expect(leadersInRegion(merc(1), homeRegion(merc(1)))).toEqual([]);
    const state = merc(2);
    const [leader, ...others] = leadersInRegion(state, homeRegion(state));
    expect(others).toEqual([]);
    expect(leader.bounty).toBe(leader.strength * LEADER_BOUNTY);
    expect(getAliveNpcGroupsInSystem(state, leader.systemId, state.lastUpdatedAt).some(group => group.id === leader.id)).toBe(true);
  });

  it('move on with the clock, and are replaced after their stay', () => {
    const state = merc(2);
    const [leader] = leadersInRegion(state, homeRegion(state));
    const later = leadersInRegion(state, homeRegion(state), leader.leavesAt);
    expect(later[0].id).not.toBe(leader.id);
    expect(leaderById(state, leader.id, leader.leavesAt)).toBeNull();
  });

  it('are hunted down by a fleet that is strong enough, which then patrols', () => {
    const state = withCruisers(merc(2), 14);
    const [leader] = leadersInRegion(state, homeRegion(state));
    const done = afterHours(huntLeaderInState(state, firstFleet(state), leader.id)!, 6);
    expect(pathCount(done, 'leadersBeaten')).toBeGreaterThanOrEqual(1);
    expect(freeLeaders(done, homeRegion(state)).some(entry => entry.id === leader.id)).toBe(false);
    expect(Object.values(pathsOf(done).influence ?? {}).some(amount => amount >= 3)).toBe(true);
    expect(done.systems.fleet.fleets[firstFleet(state)].combatOrder?.type ?? 'patrol').toBe('patrol');
  });
});

describe('strongholds', () => {
  it('stand in a region from rank 4, in three stages of rising strength', () => {
    expect(strongholdIn(merc(3), homeRegion(merc(3)))).toBeNull();
    const state = merc(4);
    const hold = strongholdIn(state, homeRegion(state))!;
    expect(hold.stages.map(stage => stage.strength)).toEqual([...hold.stages.map(stage => stage.strength)].sort((a, b) => a - b));
    expect(systemOf(state.galaxy.seed, hold.systemId)!.security).not.toBe('highsec');
    expect(strongholdWorth(hold)).toBeGreaterThan(hold.strength * 6000);
  });

  it('take more damage and hurt less when the fleet is stronger', () => {
    const stage = { name: 'x', strength: 200, health: 2000 };
    expect(assaultRound(400, stage).hullDamage).toBeLessThan(assaultRound(100, stage).hullDamage);
    expect(assaultRound(400, stage).damage).toBeGreaterThan(assaultRound(100, stage).damage);
  });

  it('keep their damage between assaults and pay when taken', () => {
    const state = withCruisers(merc(4), 10);
    const id = firstFleet(state);
    const hold = strongholdIn(state, homeRegion(state))!;
    const hours = assaultHours(hold, computeFleetCombatRating(state, id));
    const part = afterHours(assaultStronghold(state, id, hold.id)!, 2);
    const fought = strongholdById(part, hold.id)!;
    expect(fought.stage + fought.damage).toBeGreaterThan(0);
    const done = afterHours(part, Math.ceil(hours * 2) + 3);
    expect(pathCount(done, 'strongholdsTaken')).toBe(1);
    expect(done.resources.credits).toBeGreaterThan(state.resources.credits + hold.strength * 6000);
    expect(assaultStronghold(done, id, hold.id)).toBeNull();
  });
});
