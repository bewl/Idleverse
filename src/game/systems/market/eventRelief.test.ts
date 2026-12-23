import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { getSystemById } from '@/game/galaxy/galaxy.gen';
import {
  MARKET_EVENT_LENGTH_BY_SECURITY,
  MARKET_EVENT_MAX_HOURS,
  MARKET_EVENT_MAX_LENGTH_FACTOR,
  MARKET_EVENT_MIN_HOURS,
  MARKET_EVENT_RELIEF_FADE_HOURS,
  activeMarketEvents,
  marketEventById,
  marketEventFaded,
  marketEventIntensity,
  marketEventLengthFactor,
  marketEventStockFactor,
  type MarketEvent,
} from '@/game/systems/market/marketEvents';
import { marketEventReliefNeeded, recordMarketTrade } from '@/game/systems/market/market.logic';
import { creditEventRelief } from '@/game/systems/market/eventRelief';
import { buildTickNotifications } from '@/game/notifications/notification.logic';
import type { GameState } from '@/types/game.types';
import type { FactionId } from '@/types/faction.types';

const HOUR = 3_600_000;
const NOW = Date.UTC(2027, 0, 1);
const LONG_AGO = NOW - 90 * 24 * HOUR;

function stateAt(nowMs: number): GameState {
  const state = structuredClone(createInitialState());
  state.lastUpdatedAt = nowMs;
  state.corp.foundedAt = LONG_AGO;
  return state;
}

function findAtPeak(seed: number, accept: (event: MarketEvent) => boolean): { event: MarketEvent; at: number } {
  for (let hour = 0; hour < 24 * 60; hour++) {
    const at = NOW + hour * HOUR;
    const event = activeMarketEvents(seed, at, LONG_AGO).find(candidate => accept(candidate) && marketEventIntensity(candidate, at) === 1);
    if (event) return { event, at };
  }
  throw new Error('no matching event at its peak in sixty days');
}

function claimedCentre(seed: number, event: MarketEvent): boolean {
  return !!getSystemById(seed, event.centerSystemId).factionId;
}

describe('market event length by place', () => {
  it('runs shorter in busy safe space and longer in remote space', () => {
    const seed = createInitialState().galaxy.seed;
    const events = Array.from({ length: 24 * 30 / 4 }, (_, step) => activeMarketEvents(seed, NOW + step * 4 * HOUR, LONG_AGO)).flat();
    for (const event of events) {
      const hours = (event.endMs - event.startMs) / HOUR;
      const centre = getSystemById(seed, event.centerSystemId);
      const factor = marketEventLengthFactor(seed, centre.id, centre.security);
      expect(hours).toBeGreaterThanOrEqual(MARKET_EVENT_MIN_HOURS * factor - 0.01);
      expect(hours).toBeLessThanOrEqual(MARKET_EVENT_MAX_HOURS * factor + 0.01);
      expect(factor).toBeLessThanOrEqual(MARKET_EVENT_MAX_LENGTH_FACTOR);
    }
    expect(MARKET_EVENT_LENGTH_BY_SECURITY.highsec).toBeLessThan(MARKET_EVENT_LENGTH_BY_SECURITY.nullsec);
  });

  it('finds an event again from its id', () => {
    const seed = createInitialState().galaxy.seed;
    const event = activeMarketEvents(seed, NOW, LONG_AGO)[0];
    expect(marketEventById(seed, event.id)).toEqual(event);
    expect(marketEventById(seed, 'nope')).toBeNull();
  });
});

describe('relieving market events', () => {
  it('counts deliveries into a shortage and ignores trades that do not help', () => {
    const seed = createInitialState().galaxy.seed;
    const { event, at } = findAtPeak(seed, candidate => candidate.kind === 'shortage');
    const state = stateAt(at);
    const good = event.goods[0];
    const bought = recordMarketTrade(state, good, event.centerSystemId, -10);
    expect(bought.eventRelief?.[event.id]).toBeUndefined();
    const other = recordMarketTrade(state, good === 'ferrite' ? 'silite' : 'ferrite', event.centerSystemId, 10);
    expect(other.eventRelief?.[event.id]).toBeUndefined();
    const sold = recordMarketTrade(state, good, event.centerSystemId, 10);
    const relief = sold.eventRelief?.[event.id];
    expect(relief?.units).toBeCloseTo(10, 5);
    expect(relief?.needed).toBe(marketEventReliefNeeded(state, event).needed);
    expect(relief?.relievedAt).toBeNull();
  });

  it('counts buying out of a glut', () => {
    const seed = createInitialState().galaxy.seed;
    const { event, at } = findAtPeak(seed, candidate => candidate.kind === 'glut');
    const state = stateAt(at);
    expect(recordMarketTrade(state, event.goods[0], event.centerSystemId, 10).eventRelief?.[event.id]).toBeUndefined();
    expect(recordMarketTrade(state, event.goods[0], event.centerSystemId, -10).eventRelief?.[event.id]?.units).toBeCloseTo(10, 5);
  });

  it('needs far more units at a hub than at an outpost', () => {
    const state = stateAt(NOW);
    const seed = state.galaxy.seed;
    const hub = findAtPeak(seed, candidate => candidate.kind === 'shortage' && getSystemById(seed, candidate.centerSystemId).security === 'highsec');
    const remote = findAtPeak(seed, candidate => candidate.kind === 'shortage' && getSystemById(seed, candidate.centerSystemId).security === 'nullsec' && candidate.goods[0] === hub.event.goods[0]);
    expect(marketEventReliefNeeded(state, hub.event).needed).toBeGreaterThan(marketEventReliefNeeded(state, remote.event).needed);
  });

  it('ends the event once enough is delivered, then fades it out of the market', () => {
    const seed = createInitialState().galaxy.seed;
    const { event, at } = findAtPeak(seed, candidate => candidate.kind === 'shortage');
    let state = stateAt(at);
    const { needed } = marketEventReliefNeeded(state, event);
    state = { ...state, galaxy: recordMarketTrade(state, event.goods[0], event.centerSystemId, needed + 1) };
    const relief = state.galaxy.eventRelief![event.id];
    expect(relief.relievedAt).toBe(at);
    expect(marketEventIntensity(event, at, relief)).toBe(1);
    const later = at + MARKET_EVENT_RELIEF_FADE_HOURS * HOUR;
    expect(marketEventIntensity(event, later, relief)).toBe(0);
    expect(marketEventFaded(relief, later)).toBe(true);
    expect(marketEventStockFactor([event], event.x, event.y, event.goods[0], later, state.galaxy.eventRelief)).toBe(1);
    const again = recordMarketTrade({ ...state, lastUpdatedAt: at + HOUR }, event.goods[0], event.centerSystemId, 50);
    expect(again.eventRelief![event.id].units).toBe(relief.units);
  });

  it('pays marks and standing once, and sends an Inbox note', () => {
    const seed = createInitialState().galaxy.seed;
    const { event, at } = findAtPeak(seed, candidate => candidate.kind === 'shortage' && claimedCentre(seed, candidate));
    let state = stateAt(at);
    const { needed } = marketEventReliefNeeded(state, event);
    state = { ...state, galaxy: recordMarketTrade(state, event.goods[0], event.centerSystemId, needed + 1) };
    const factionId = getSystemById(seed, event.centerSystemId).factionId as FactionId;
    const before = { isk: state.resources.credits ?? 0, rep: state.systems.factions.rep[factionId] };
    const paid = creditEventRelief(state);
    expect(paid.credits).toHaveLength(1);
    expect(paid.credits[0].isk).toBeGreaterThan(0);
    expect(paid.state.resources.credits).toBe(before.isk + paid.credits[0].isk);
    expect(paid.state.systems.factions.rep[factionId]).toBeGreaterThan(before.rep);
    expect(creditEventRelief(paid.state).credits).toHaveLength(0);

    const notes = buildTickNotifications(state, paid.state, {
      newState: paid.state, completedManufacturing: {}, completedResearch: [], completedCopies: [], completedReprocessing: [], relievedEvents: paid.credits,
    }, []);
    const note = notes.entries.find(entry => entry.sourceKey === event.id);
    expect(note?.title).toMatch(/^You ended the /);
    expect(note?.focusTarget).toMatchObject({ panelId: 'starmap', entityType: 'system', entityId: event.centerSystemId });
  });

  it('drops records for events that have ended', () => {
    const seed = createInitialState().galaxy.seed;
    const { event, at } = findAtPeak(seed, candidate => candidate.kind === 'shortage');
    let state = stateAt(at);
    state = { ...state, galaxy: recordMarketTrade(state, event.goods[0], event.centerSystemId, 5) };
    expect(creditEventRelief(state).state.galaxy.eventRelief![event.id]).toBeDefined();
    const after = creditEventRelief({ ...state, lastUpdatedAt: event.endMs + 1 });
    expect(after.state.galaxy.eventRelief![event.id]).toBeUndefined();
  });
});
