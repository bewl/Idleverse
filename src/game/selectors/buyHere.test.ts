import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { getPurchaseQuote } from '@/game/systems/market/market.logic';
import { getStationInSystem } from '@/game/systems/factions/faction.logic';
import { BUY_AMOUNTS, groupBuyRows, maxAffordableUnits, overviewRows, selectBuyHere } from '@/game/selectors/buyHere';
import type { GameState } from '@/types/game.types';

function marketState(): { state: GameState; systemId: string } {
  const state = structuredClone(createInitialState());
  state.unlocks['system-market'] = true;
  const systems = generateGalaxy(state.galaxy.seed);
  const index = systems.findIndex((system, i) => system.id !== state.galaxy.currentSystemId && getStationInSystem(system, state.galaxy.seed, i)?.services.includes('market'));
  const systemId = systems[index].id;
  state.galaxy.visitedSystems = { ...(state.galaxy.visitedSystems ?? {}), [systemId]: true } as GameState['galaxy']['visitedSystems'];
  return { state, systemId };
}

describe('buy here', () => {
  it('prices each good against selling it at HQ without freight, widest gap first', () => {
    const { state, systemId } = marketState();
    const view = selectBuyHere(state, systemId);
    expect(view.blocked).toBeNull();
    expect(view.rows.length).toBeGreaterThan(0);
    for (const row of view.rows) {
      expect(row.totalCost).toBeCloseTo(row.unitPrice * row.units, 5);
      expect(row.gap).toBeCloseTo(row.hqSale - row.totalCost, 5);
      expect(row.affordable).toBe(view.credits >= row.totalCost);
    }
    for (let i = 1; i < view.rows.length; i++) expect(view.rows[i - 1].gapShare).toBeGreaterThanOrEqual(view.rows[i].gapShare);
  });

  it('prices each kind of good for its own amount, and changes only the kind asked for', () => {
    const { state, systemId } = marketState();
    const start = selectBuyHere(state, systemId).rows;
    for (const row of start) expect(row.units).toBe(Math.min(BUY_AMOUNTS[row.group!][0], row.stock));
    const more = selectBuyHere(state, systemId, { modules: 5 }).rows;
    for (const row of more) expect(row.units).toBe(Math.min(row.group === 'modules' ? 5 : BUY_AMOUNTS[row.group!][0], row.stock));
  });

  it('puts every good in exactly one group, keeping the widest gap first', () => {
    const { state, systemId } = marketState();
    const { rows } = selectBuyHere(state, systemId);
    const groups = groupBuyRows(rows);
    expect(groups.map(group => group.id)).toEqual(['ores', 'minerals', 'parts', 'modules']);
    expect(groups.flatMap(group => group.rows.map(row => row.resourceId)).sort()).toEqual(rows.map(row => row.resourceId).sort());
    for (const group of groups) {
      expect(group.rows).toEqual(rows.filter(row => row.group === group.id));
      expect(group.higherAtHq).toBe(group.rows.filter(row => row.gap > 0).length);
    }
    expect(groupBuyRows(rows.filter(row => row.group === 'ores'))).toHaveLength(1);
  });

  it('never hides a good that sells higher at HQ, nor the selected one, from the overview', () => {
    const { state, systemId } = marketState();
    const [group] = groupBuyRows(selectBuyHere(state, systemId).rows);
    const last = group.rows[group.rows.length - 1].resourceId;
    expect(overviewRows({ ...group, higherAtHq: 0 }, 3, null)).toEqual(group.rows.slice(0, 3));
    expect(overviewRows({ ...group, higherAtHq: 5 }, 3, null)).toEqual(group.rows.slice(0, 5));
    expect(overviewRows({ ...group, higherAtHq: 0 }, 3, last).map(row => row.resourceId)).toContain(last);
  });

  it('finds the most units the corporation can pay for', () => {
    const { state, systemId } = marketState();
    const [row] = selectBuyHere(state, systemId, { ores: 1, minerals: 1, parts: 1, modules: 1 }).rows;
    state.resources.credits = row.totalCost * 40;
    const units = maxAffordableUnits(state, row.resourceId, systemId);
    expect(units).toBeGreaterThan(0);
    expect(getPurchaseQuote(state, row.resourceId, systemId, units)!.totalCost).toBeLessThanOrEqual(state.resources.credits);
    if (units < row.stock) expect(getPurchaseQuote(state, row.resourceId, systemId, units + 1)!.totalCost).toBeGreaterThan(state.resources.credits);
    state.resources.credits = 0;
    expect(maxAffordableUnits(state, row.resourceId, systemId)).toBe(0);
  });

  it('says why nothing can be bought at HQ or in a system never visited', () => {
    const { state } = marketState();
    expect(selectBuyHere(state, state.galaxy.currentSystemId).blocked).toMatch(/HQ/);
    const systems = generateGalaxy(state.galaxy.seed);
    const unvisited = systems.find(system => !state.galaxy.visitedSystems?.[system.id] && system.id !== state.galaxy.currentSystemId)!;
    expect(selectBuyHere(state, unvisited.id).blocked).toMatch(/visit/);
  });
});
