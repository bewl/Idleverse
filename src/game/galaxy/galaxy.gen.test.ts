import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { generateGalaxy, generateGalaxyPositions, galaxyLayout, galaxyRegions, getSystemById, getSystemByIndex, systemDistance, GALAXY_SYSTEM_COUNT, GALAXY_WIDTH_LY, HOME_REGION_NAME } from '@/game/galaxy/galaxy.gen';
import { DEFAULT_GALAXY_LAYOUT, generateGalaxyLayout } from '@/game/galaxy/galaxyLayout';
import { canJumpBetween, jumpGraph } from '@/game/galaxy/jumpGraph';
import { DEFAULT_GALAXY_SEED } from '@/stores/initialState';
import type { StarSystem } from '@/types/galaxy.types';

const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const BASE_JUMP = DEFAULT_GALAXY_LAYOUT.baseJumpLY / GALAXY_WIDTH_LY;

function reachable(neighbours: readonly (readonly number[])[], start: number, allowed: (index: number) => boolean = () => true): Set<number> {
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length) {
    const index = queue.pop()!;
    for (const next of neighbours[index]) {
      if (!seen.has(next) && allowed(next)) { seen.add(next); queue.push(next); }
    }
  }
  return seen;
}

describe('galaxy generation', () => {
  it('matches the recorded layout', () => {
    expect(hash(generateGalaxy(DEFAULT_GALAXY_SEED))).toBe('fdd24ad6573fea2a6ab25e19ec21f80fdfd888720e2e8cbd036870b6bd2bbcd4');
    expect(hash(generateGalaxy(12345))).toBe('64a4a7017b96a35c4c082cafaae64f65ba8a729f9311ee7f38881d8827702121');
    expect(hash(generateGalaxyPositions(12345))).toBe('166b917f0f145e852c774100ddee0a9500b0c0c45037f80d1305c569c1781596');
    expect(hash(getSystemById(DEFAULT_GALAXY_SEED, 'sys-37'))).toBe('9ae8ad69cd316304721318d626673441781eff2b9b56a6d2b4012cd49d886d24');
    expect(hash(getSystemById(DEFAULT_GALAXY_SEED, 'home'))).toBe('f2e5702c2582be594a9b58e08262d7fcba49f2329456f953d6d22d4ec11a76a3');
  });

  it('generates every system with its own name, renaming its bodies to match', () => {
    const galaxy = generateGalaxy(DEFAULT_GALAXY_SEED);
    expect(galaxy).toHaveLength(GALAXY_SYSTEM_COUNT);
    expect(new Set(galaxy.map(system => system.name)).size).toBe(galaxy.length);
    for (const system of galaxy) {
      for (const body of system.bodies) expect(body.name.startsWith(system.name)).toBe(true);
    }
  });

  it('keeps systems at least 4.7 light-years apart and close to the galactic plane', () => {
    const galaxy = generateGalaxy(DEFAULT_GALAXY_SEED);
    const graph = jumpGraph(galaxy, 4.8 / GALAXY_WIDTH_LY);
    const tooClose = graph.neighbours.some((list, index) => list.some(other => systemDistance(galaxy[index], galaxy[other]) < 4.7 / GALAXY_WIDTH_LY));
    expect(tooClose).toBe(false);
    for (const system of galaxy) {
      expect(system.x).toBeGreaterThanOrEqual(0);
      expect(system.x).toBeLessThanOrEqual(1);
      expect(system.y).toBeGreaterThanOrEqual(0);
      expect(system.y).toBeLessThanOrEqual(1);
      expect(Math.abs(system.z - 0.5)).toBeLessThanOrEqual(DEFAULT_GALAXY_LAYOUT.heightSpread.max);
    }
  });

  it.each([DEFAULT_GALAXY_SEED, 12345, 7])('reaches every system from home at the base jump range (seed %i)', seed => {
    const galaxy = generateGalaxy(seed);
    expect(reachable(jumpGraph(galaxy, BASE_JUMP).neighbours, 0).size).toBe(galaxy.length);
  });

  it('finds the same allowed jump neighbours as comparing every pair', () => {
    const galaxy = generateGalaxy(DEFAULT_GALAXY_SEED).slice(0, 1500);
    const range = 9 / GALAXY_WIDTH_LY;
    const graph = jumpGraph(galaxy, range);
    for (let i = 0; i < galaxy.length; i += 1) {
      const expected: number[] = [];
      for (let j = 0; j < galaxy.length; j += 1) {
        if (j !== i && systemDistance(galaxy[i], galaxy[j]) <= range && canJumpBetween(galaxy[i], galaxy[j])) expected.push(j);
      }
      expect(graph.neighbours[i]).toEqual(expected);
    }
  });

  it('clusters systems unevenly, with empty voids between them', () => {
    const galaxy = generateGalaxy(DEFAULT_GALAXY_SEED);
    const cells = 18;
    const counts = new Array(cells * cells).fill(0);
    for (const system of galaxy) counts[Math.min(cells - 1, Math.floor(system.x * cells)) * cells + Math.min(cells - 1, Math.floor(system.y * cells))]++;
    const occupied = counts.filter(count => count > 0);
    const mean = occupied.reduce((sum, count) => sum + count, 0) / occupied.length;
    const spread = Math.sqrt(occupied.reduce((sum, count) => sum + (count - mean) ** 2, 0) / occupied.length) / mean;
    expect(spread).toBeGreaterThan(0.5);
    expect(counts.filter(count => count === 0).length).toBeGreaterThan(cells * cells * 0.2);
  });

  it('lets neighbouring regions share broad borders with stars on both sides', () => {
    const galaxy = generateGalaxy(DEFAULT_GALAXY_SEED);
    const regions = galaxyRegions(DEFAULT_GALAXY_SEED);
    expect(regions.length).toBeGreaterThanOrEqual(8);
    expect(reachable(regions.map(region => region.neighbours), 0).size).toBe(regions.length);
    const layout = galaxyLayout(DEFAULT_GALAXY_SEED);
    const broad = layout.borders.filter(border => border.length >= 20);
    expect(broad.length).toBeGreaterThan(layout.borders.length * 0.4);
    expect(layout.systems.filter(system => system.corridor).length).toBeLessThan(galaxy.length * 0.02);
  });

  it('enforces each border through which jumps may cross it', () => {
    const galaxy = generateGalaxy(DEFAULT_GALAXY_SEED);
    const layout = galaxyLayout(DEFAULT_GALAXY_SEED);
    const kinds = new Set(layout.borders.map(border => border.permeability));
    expect(kinds.has('open')).toBe(true);
    expect(kinds.size).toBeGreaterThan(1);
    const permeability = new Map(layout.borders.map(border => [border.regions.join(':'), border.permeability]));
    const allowedPairs = new Set(layout.borders.flatMap(border => border.crossings.map(pair => pair.join(':'))));
    const graph = jumpGraph(galaxy, BASE_JUMP);
    graph.neighbours.forEach((list, i) => list.forEach(j => {
      const ri = galaxy[i].regionIndex, rj = galaxy[j].regionIndex;
      if (ri === rj || j < i) return;
      const kind = permeability.get(ri < rj ? `${ri}:${rj}` : `${rj}:${ri}`);
      if (kind !== 'open') expect(allowedPairs.has(`${i}:${j}`)).toBe(true);
    }));
    const blocked = layout.borders.find(border => border.permeability !== 'open');
    expect(blocked).toBeDefined();
    const [a, b] = blocked!.regions;
    const inA = galaxy.filter(system => system.regionIndex === a);
    const inB = galaxy.filter(system => system.regionIndex === b);
    const refused = inA.some(x => inB.some(y => systemDistance(x, y) <= BASE_JUMP && !canJumpBetween(x, y)));
    expect(refused).toBe(true);
  });

  it('sets border permeability by how the holders regard each other, not by security', () => {
    const tally = { rival: [0, 0], unclaimed: [0, 0] };
    for (const seed of [DEFAULT_GALAXY_SEED, 12345, 7]) {
      for (const border of galaxyLayout(seed).borders) {
        if (border.hazard || (border.relation !== 'rival' && border.relation !== 'unclaimed')) continue;
        tally[border.relation][0]++;
        if (border.permeability !== 'open') tally[border.relation][1]++;
      }
    }
    expect(tally.rival[0]).toBeGreaterThan(0);
    expect(tally.unclaimed[0]).toBeGreaterThan(0);
    expect(tally.rival[1] / tally.rival[0]).toBeGreaterThan(tally.unclaimed[1] / tally.unclaimed[0]);
  });

  it('sets security from civilisation: a contiguous Lit space core around home, Dark space in the outer reaches', () => {
    const galaxy = generateGalaxy(DEFAULT_GALAXY_SEED);
    const share = (tier: StarSystem['security']) => galaxy.filter(system => system.security === tier).length / galaxy.length;
    expect(share('highsec')).toBeGreaterThan(0.22);
    expect(share('highsec')).toBeLessThan(0.38);
    expect(share('lowsec')).toBeGreaterThan(0.18);
    expect(share('nullsec')).toBeGreaterThan(0.35);
    expect(galaxy[0].security).toBe('highsec');
    const graph = jumpGraph(galaxy, BASE_JUMP);
    const core = reachable(graph.neighbours, 0, index => galaxy[index].security === 'highsec');
    const highsec = galaxy.filter(system => system.security === 'highsec').length;
    expect(core.size / highsec).toBeGreaterThan(0.6);
    const regions = galaxyRegions(DEFAULT_GALAXY_SEED);
    const remoteNull = galaxy.filter(system => regions[system.regionIndex].character === 'remote');
    expect(remoteNull.filter(system => system.security === 'nullsec').length / remoteNull.length).toBeGreaterThan(0.6);
  });

  it('keeps a few deliberate exceptions to the security pattern', () => {
    const exceptions = galaxyLayout(DEFAULT_GALAXY_SEED).systems.filter(system => system.exception !== null);
    expect(exceptions.length).toBeGreaterThan(0);
    expect(exceptions.length).toBeLessThan(GALAXY_SYSTEM_COUNT * 0.06);
  });

  it('names each region once and gives every system its region name', () => {
    const galaxy = generateGalaxy(DEFAULT_GALAXY_SEED);
    const regions = galaxyRegions(DEFAULT_GALAXY_SEED);
    expect(new Set(regions.map(region => region.name)).size).toBe(regions.length);
    expect(regions[0].name).toBe(HOME_REGION_NAME);
    expect(galaxy[0].regionName).toBe(HOME_REGION_NAME);
    for (const system of galaxy) expect(system.regionName).toBe(regions[system.regionIndex].name);
    for (const region of regions) expect(region.systemCount).toBeGreaterThan(0);
    for (const system of galaxy) expect(system.factionId === null || system.factionId === regions[system.regionIndex].factionId).toBe(true);
  });

  it('generates the same layout from the same seed, and follows its settings', () => {
    expect(hash(generateGalaxyLayout(31))).toBe(hash(generateGalaxyLayout(31)));
    const small = generateGalaxyLayout(31, { ...DEFAULT_GALAXY_LAYOUT, systemCount: 900, regionCount: 6, widthLY: 380, reserveSystems: 40 });
    expect(small.systems).toHaveLength(900);
    expect(small.regions.length).toBeLessThanOrEqual(6);
  });

  it('returns the cached galaxy on repeat calls', () => {
    expect(generateGalaxy(777)).toBe(generateGalaxy(777));
    expect(getSystemByIndex(777, 12)).toBe(generateGalaxy(777)[12]);
  });

  it('keeps seeds independent after the cache evicts older entries', () => {
    const first = hash(generateGalaxy(1));
    for (let seed = 2; seed < 7; seed += 1) generateGalaxy(seed);
    expect(hash(generateGalaxy(1))).toBe(first);
    expect(hash(generateGalaxy(2))).not.toBe(first);
  }, 30_000);

  it('falls back to a centre system for out-of-range ids', () => {
    const system = getSystemByIndex(DEFAULT_GALAXY_SEED, GALAXY_SYSTEM_COUNT + 5);
    expect(system.x).toBe(0.5);
    expect(system.y).toBe(0.5);
  });
});
