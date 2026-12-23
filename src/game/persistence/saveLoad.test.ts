import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadGame, saveGame } from '@/game/persistence/saveLoad';
import { deployShip } from '@/game/systems/fleet/fleet.logic';
import { HULL_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { useGameStore } from '@/stores/gameStore';
import { createInitialState } from '@/stores/initialState';
import type { GameState } from '@/types/game.types';

const kept = new Map<string, string>();

beforeEach(() => {
  kept.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  });
});

afterEach(() => vi.unstubAllGlobals());

function skillSave(levels: Record<string, number>): GameState {
  const state = structuredClone(createInitialState()) as GameState & { systems: { skills?: unknown } };
  delete (state as { licences?: unknown }).licences;
  state.systems.skills = { levels, queue: [], activeSkillId: null, activeProgress: 0 };
  return state;
}

describe('a save from before there were licences', () => {
  it('gets the licences for what its skills had opened, and loses the skills', () => {
    saveGame(skillSave({ trade: 4, industrial: 1, 'spaceship-command': 2 }));
    const loaded = loadGame()!.state;
    expect(loaded.licences).toEqual({ 'broker-seat': 1, 'trade-routes': 2, haulers: 1, patrol: 1 });
    expect('skills' in loaded.systems).toBe(false);
  });

  it('keeps the licences of a newer save as they are', () => {
    saveGame({ ...createInitialState(), licences: { factory: 1 } });
    expect(loadGame()!.state.licences).toEqual({ factory: 1 });
  });
});

describe('buying a licence in the game', () => {
  const store = () => useGameStore.getState();

  it('takes the marks, books it under licences and opens the hull it covers', () => {
    const start = structuredClone(createInitialState());
    start.resources = { ...start.resources, credits: 50_000, [HULL_DEFINITIONS.hauler.resourceId]: 1 };
    useGameStore.setState({ state: start });
    expect(deployShip(store().state, 'hauler')).toBeNull();
    expect(store().buyLicence('haulers')).toBe(true);
    expect(store().state.resources.credits).toBe(42_000);
    expect(store().state.history?.open?.io?.licences).toBe(-8_000);
    expect(store().state.history?.events.some(event => event.kind === 'licence')).toBe(true);
    expect(deployShip(store().state, 'hauler')).not.toBeNull();
  });

  it('refuses what the bank cannot pay for', () => {
    useGameStore.setState({ state: { ...createInitialState(), resources: { credits: 10 } } });
    expect(store().buyLicence('haulers')).toBe(false);
    expect(store().state.licences?.haulers ?? 0).toBe(0);
  });
});
