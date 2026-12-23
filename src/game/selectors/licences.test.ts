import { describe, expect, it } from 'vitest';
import { FOCUS_IDS, type FocusId } from '@/game/focus/focus.config';
import { foundCorporation } from '@/game/focus/founding';
import { LICENCES, LICENCE_IDS } from '@/game/licences/licences.config';
import { LICENCE_SPEND_SHARE, licenceFacts, licenceRows, plannedLicences, startLicences, suggestLicence, withinLicenceBudget } from '@/game/selectors/licences';
import { firstFleet } from '@/game/paths/testing';
import type { GameState, TradeRoute } from '@/types/game.types';

const found = (focus: FocusId, credits = 1_000_000): GameState => {
  const state = foundCorporation({ name: 'Test', motto: '', focus });
  return { ...state, resources: { ...state.resources, credits } };
};

function withRoutes(state: GameState, count: number): GameState {
  const route = (index: number) => ({ id: `route-${index}`, fleetId: firstFleet(state) }) as TradeRoute;
  return { ...state, systems: { ...state.systems, fleet: { ...state.systems.fleet, tradeRoutes: Array.from({ length: count }, (_, index) => route(index)) } } };
}

describe('the Licences screen', () => {
  it('lists every licence once, with those a corporation starts with held', () => {
    for (const focus of FOCUS_IDS) {
      const state = found(focus);
      const rows = licenceRows(state).flatMap(group => group.rows);
      expect(rows.map(row => row.id).sort()).toEqual([...LICENCE_IDS].sort());
      for (const { id, step } of startLicences(focus)) expect(rows.find(row => row.id === id)?.held).toBe(step);
      expect(rows.filter(row => row.suggested).map(row => row.id)).toEqual(plannedLicences(state).map(next => next.id));
    }
  });

  it('shows the full price beside a cheaper one, and only then', () => {
    const rows = licenceRows(found('trader')).flatMap(group => group.rows);
    const forecasts = rows.find(row => row.id === 'market-forecasts')!;
    expect(forecasts.fullPrice).toBe(LICENCES['market-forecasts'].steps[0].price);
    expect(forecasts.price).toBeLessThan(forecasts.fullPrice!);
    expect(rows.find(row => row.id === 'cruisers')?.fullPrice).toBeNull();
  });
});

describe('the licence worth buying next', () => {
  it('leaves most of the bank alone', () => {
    const state = found('trader');
    const { id, price } = suggestLicence(state)!;
    expect(withinLicenceBudget({ ...state, resources: { ...state.resources, credits: price / LICENCE_SPEND_SHARE } }, id)).toBe(true);
    expect(withinLicenceBudget({ ...state, resources: { ...state.resources, credits: price * 1.5 } }, id)).toBe(false);
  });

  it('is not more trade routes while one is still free', () => {
    const state = { ...found('trader'), licences: { 'broker-seat': 1, 'trade-routes': 1, haulers: 1, 'market-forecasts': 1 } };
    expect(suggestLicence(state)?.id).toBe('corporation-intel');
    expect(suggestLicence(withRoutes(state, 1))).toMatchObject({ id: 'trade-routes', step: 2 });
  });

  it('says what it costs, leaves and changes', () => {
    expect(licenceFacts(found('trader'), 'trade-routes')).toEqual([
      { label: 'Price', value: '240.0K mk' },
      { label: 'Left in the bank', value: '760.0K mk' },
      { label: 'Trade routes', value: '1 → 2' },
    ]);
  });
});
