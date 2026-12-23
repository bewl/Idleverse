import { describe, expect, it } from 'vitest';
import { chartedName, homeConstellationIds, isCharted, STARTING_SYSTEM_ID, UNCHARTED_SYSTEM_NAME, withPublicCharts } from '@/game/galaxy/charted';
import { createInitialState } from '@/stores/initialState';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { makeSystemFilter, type MapFilters } from '@/ui/scene/galaxy/galaxyMap.model';

const DEFAULT_FILTERS: MapFilters = {
  highsec: true, lowsec: true, nullsec: true, showLabels: true, showRegions: true, showTerritories: true, showJumpLines: true, showMarketEvents: true, showConvoys: true, onlyVisited: false,
  onlyWithBelts: false, hasNullOres: false, showOperations: true, onlyOperations: false,
};

describe('charted systems', () => {
  const systems = generateGalaxy(4242);
  const known = systems[5];
  const unknown = systems[6];
  const knowledge = { visitedSystems: { [known.id]: true }, currentSystemId: 'home' };

  it('knows visited systems and the one the player is in, and nothing else', () => {
    expect(isCharted(knowledge, known.id)).toBe(true);
    expect(isCharted(knowledge, 'home')).toBe(true);
    expect(isCharted(knowledge, unknown.id)).toBe(false);
  });

  it('shows the real name only once charted', () => {
    expect(chartedName(knowledge, known)).toBe(known.name);
    expect(chartedName(knowledge, unknown)).toBe(UNCHARTED_SYSTEM_NAME);
  });

  it('never finds an uncharted system by name or by what it holds', () => {
    const visited = { [known.id]: true };
    expect(makeSystemFilter(DEFAULT_FILTERS, unknown.name, visited)(unknown)).toBe(false);
    expect(makeSystemFilter(DEFAULT_FILTERS, known.name, visited)(known)).toBe(true);
    expect(makeSystemFilter({ ...DEFAULT_FILTERS, onlyWithBelts: true }, '', visited)(unknown)).toBe(false);
    const hidden = { ...DEFAULT_FILTERS, highsec: false, lowsec: false, nullsec: false };
    expect(makeSystemFilter(hidden, '', visited)(unknown)).toBe(true);
    expect(makeSystemFilter(hidden, '', visited)(known)).toBe(false);
  });
});

describe('public star charts', () => {
  it('charts the Lit systems of the starting constellation, and nothing beyond it', () => {
    const seed = 4242;
    const systems = generateGalaxy(seed);
    const home = systems.find(system => system.id === STARTING_SYSTEM_ID)!;
    const ids = homeConstellationIds(seed);
    expect(ids).toContain(STARTING_SYSTEM_ID);
    expect(ids.length).toBeGreaterThan(1);
    for (const id of ids) {
      const system = systems.find(candidate => candidate.id === id)!;
      expect(system.regionName).toBe(home.regionName);
      expect(system.constellationIndex).toBe(home.constellationIndex);
      expect(system.security).toBe('highsec');
    }
    expect(ids.length).toBeLessThan(systems.filter(system => system.regionName === home.regionName).length);
  });

  it('adds to what is already charted and can be applied twice', () => {
    const once = withPublicCharts(4242, { 'sys-3999': true });
    expect(once['sys-3999']).toBe(true);
    expect(withPublicCharts(4242, once)).toEqual(once);
  });

  it('starts every new game with the starting constellation charted', () => {
    const state = createInitialState();
    for (const id of homeConstellationIds(state.galaxy.seed)) expect(state.galaxy.visitedSystems[id]).toBe(true);
  });
});
