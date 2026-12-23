import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { generateGalaxy, getSystemById } from '@/game/galaxy/galaxy.gen';
import { UNCHARTED_SYSTEM_NAME } from '@/game/galaxy/charted';
import type { NpcLaneLine } from '@/game/selectors/convoys';
import { MAX_NEIGHBOURS, fleetLegAt, laneTraders, legAlong, neighbourToward, systemNeighbours, systemSeenFrom } from '@/game/selectors/systemLanes';
import type { PlayerFleet } from '@/types/game.types';

const { galaxy } = createInitialState();
const home = getSystemById(galaxy.seed, 'home');

function flying(route: string[], departedAt: number, seconds: number): PlayerFleet {
  return { id: 'f1', fleetOrder: { destinationSystemId: route[route.length - 1], route, currentLeg: 0, securityFilter: 'shortest', pauseOnArrival: false, legDepartedAt: departedAt, legDurationSeconds: seconds } } as unknown as PlayerFleet;
}

describe('systemNeighbours', () => {
  it('lists systems one jump away, nearest first and never crowded', () => {
    const list = systemNeighbours(galaxy, home);
    expect(list.length).toBeGreaterThan(2);
    expect(list.length).toBeLessThanOrEqual(MAX_NEIGHBOURS);
    expect(list.map(entry => entry.distanceLy)).toEqual(list.map(entry => entry.distanceLy).sort((a, b) => a - b));
    for (const entry of list) {
      expect(entry.distanceLy).toBeLessThanOrEqual(20);
      expect(Math.hypot(entry.dirX, entry.dirY)).toBeCloseTo(1);
    }
  });

  it('hides the names of uncharted systems and always includes lanes in use', () => {
    const plain = systemNeighbours({ seed: galaxy.seed, visitedSystems: {}, currentSystemId: 'home' }, home);
    expect(plain.every(entry => entry.name === UNCHARTED_SYSTEM_NAME && !entry.charted)).toBe(true);
    const shown = new Set(plain.map(entry => entry.id));
    const other = generateGalaxy(galaxy.seed).find(system => system.id !== 'home' && !shown.has(system.id))!;
    expect(systemNeighbours(galaxy, home, [other.id]).some(entry => entry.id === other.id)).toBe(true);
  });
});

describe('systemSeenFrom', () => {
  it('tells one-jump systems from farther ones and names only charted ones', () => {
    const others = generateGalaxy(galaxy.seed).filter(system => system.id !== 'home');
    const knowledge = { visitedSystems: { [others[0].id]: true }, currentSystemId: 'home' };
    const seen = others.map(system => systemSeenFrom(knowledge, home, system));
    expect(seen.filter(entry => entry.charted).map(entry => entry.name)).toEqual([others[0].name]);
    expect(seen.some(entry => entry.oneJump)).toBe(true);
    expect(seen.some(entry => !entry.oneJump)).toBe(true);
    for (const entry of systemNeighbours(galaxy, home)) expect(entry.oneJump).toBe(true);
  });
});

describe('fleets on a lane', () => {
  it('leaves over the first half of a jump and arrives over the second half', () => {
    const fleet = flying(['home', 'next'], 1000, 100);
    const out = fleetLegAt(fleet, 'home', 26_000)!;
    expect(out).toMatchObject({ neighbourId: 'next', outbound: true });
    expect(legAlong(out, 26_000)).toBeCloseTo(0.5);
    expect(legAlong(out, 90_000)).toBe(1);
    expect(fleetLegAt(fleet, 'next', 26_000)).toBeNull();
    const arriving = fleetLegAt(fleet, 'next', 76_000)!;
    expect(arriving).toMatchObject({ neighbourId: 'home', outbound: false });
    expect(legAlong(arriving, 76_000)).toBeCloseTo(0.5);
    expect(legAlong(arriving, 101_000)).toBe(0);
    expect(fleetLegAt(fleet, 'elsewhere', 26_000)).toBeNull();
  });
});

describe('laneTraders', () => {
  it('shows a convoy only near its ends, on the lane that points its way', () => {
    const list = systemNeighbours(galaxy, home);
    const target = getSystemById(galaxy.seed, list[0].id);
    expect(neighbourToward(list, home, target)?.id).toBe(target.id);
    const line = { id: 'r', fromId: 'home', toId: target.id, legMs: 100_000, offsets: [0], color: '#fff', corpLabel: 'Corporation', goodName: 'Ferrite' } as unknown as NpcLaneLine;
    const lanes = new Map([['r', target.id]]);
    const at = (now: number) => laneTraders(home, [line], lanes, now);
    expect(at(10_000)).toMatchObject([{ along: 0.5, outbound: true, laden: true }]);
    expect(at(50_000)).toEqual([]);
    expect(at(190_000)).toMatchObject([{ outbound: false, laden: false }]);
    expect(at(190_000)[0].along).toBeCloseTo(0.5);
    expect(laneTraders(home, [line], new Map(), 10_000)).toEqual([]);
  });
});
