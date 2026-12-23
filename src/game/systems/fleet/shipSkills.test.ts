import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { PILOT_SKILLS } from '@/game/systems/fleet/pilotSkills.config';
import { computeFleetCargoCapacity, getShipMiningMultiplier, getShipTransitWarpBonus } from '@/game/systems/fleet/fleet.logic';
import { getFleetScanStrength } from '@/game/systems/fleet/exploration.logic';
import { fleetCombatBonuses } from '@/game/systems/combat/combat.logic';
import { getPilotMiningBonus } from '@/game/systems/fleet/pilot.logic';
import { cargoSkillsOf } from '@/game/systems/fleet/shipSkills';
import type { GameState, ShipInstance } from '@/types/game.types';

const SHIP = 'ship-test';
const FLEET = 'fleet-test';

function withShip(hull: string, wingType: 'mining' | 'hauling' | 'combat' | 'recon' = 'mining', modifiers: Record<string, number> = {}): GameState {
  const state = structuredClone(createInitialState());
  const starter = state.systems.fleet.ships['ship-starter'];
  const template = state.systems.fleet.fleets['fleet-starter'];
  const ship: ShipInstance = { ...structuredClone(starter), id: SHIP, shipDefinitionId: hull, assignedPilotId: null, fleetId: FLEET, systemId: 'home', hullDamage: 0 };
  state.systems.fleet.ships[SHIP] = ship;
  state.systems.fleet.fleets[FLEET] = {
    ...structuredClone(template), id: FLEET, shipIds: [SHIP], commanderId: null, cargoHold: {}, currentSystemId: 'home',
    wings: [{ ...structuredClone(template.wings[0]), id: 'wing-test', type: wingType, shipIds: [SHIP], commanderId: null }],
  };
  state.modifiers = { ...state.modifiers, ...modifiers };
  return state;
}

function fit(state: GameState, moduleId: string): GameState {
  const ship = state.systems.fleet.ships[SHIP];
  state.systems.fleet.ships[SHIP] = { ...ship, fittedModules: { high: [moduleId], mid: [], low: [] } };
  return state;
}

describe('every pilot skill does something', () => {
  it('grants no modifier the game never reads', () => {
    const dead = new Set(['ore-scan-depth', 'belt-scan-quality', 'ice-yield', 'drone-yield']);
    for (const skill of Object.values(PILOT_SKILLS)) {
      for (const effect of skill.effects) expect(dead.has(effect.modifier), `${skill.id} ${effect.modifier}`).toBe(false);
    }
  });

  it('has no skills for content the game does not have', () => {
    expect(PILOT_SKILLS['ice-harvesting']).toBeUndefined();
    expect(PILOT_SKILLS['drone-interfacing']).toBeUndefined();
  });
});

describe('mining class skills', () => {
  it('the Mining Frigate bonus raises mining frigate yield, and nothing else', () => {
    const plain = getShipMiningMultiplier(withShip('mining-frigate'), SHIP);
    const raised = getShipMiningMultiplier(withShip('mining-frigate', 'mining', { 'mining-frigate-bonus': 0.36 }), SHIP);
    expect(raised / plain).toBeCloseTo(1.36);
    expect(getShipMiningMultiplier(withShip('exhumer', 'mining', { 'mining-frigate-bonus': 0.36 }), SHIP)).toBeCloseTo(getShipMiningMultiplier(withShip('exhumer'), SHIP));
  });

  it('the Exhumer bonus raises exhumer yield', () => {
    const plain = getShipMiningMultiplier(withShip('exhumer'), SHIP);
    const raised = getShipMiningMultiplier(withShip('exhumer', 'mining', { 'mining-barge-bonus': 0.2 }), SHIP);
    expect(raised).toBeGreaterThan(plain);
  });

  it('counts a pilot\'s class skill only on that class of hull', () => {
    const pilot = { skills: { levels: { mining: 1, 'mining-frigate': 2 } } } as never;
    expect(getPilotMiningBonus(pilot, 'mining-frigate')).toBeCloseTo(0.05 + 2 * 0.12);
    expect(getPilotMiningBonus(pilot, 'shuttle')).toBeCloseTo(0.05);
    expect(getPilotMiningBonus(pilot)).toBeCloseTo(0.05 + 2 * 0.12);
  });
});

describe('cargo and haul bonuses', () => {
  it('the hauler cargo bonus enlarges hauler holds only', () => {
    const hauler = withShip('hauler', 'hauling', { 'hauler-cargo-bonus': 0.2 });
    const bare = computeFleetCargoCapacity(hauler.systems.fleet.fleets[FLEET], hauler.systems.fleet.ships);
    expect(computeFleetCargoCapacity(hauler.systems.fleet.fleets[FLEET], hauler.systems.fleet.ships, cargoSkillsOf(hauler))).toBeCloseTo(bare * 1.2);
    const miner = withShip('mining-frigate', 'mining', { 'hauler-cargo-bonus': 0.2 });
    const minerBare = computeFleetCargoCapacity(miner.systems.fleet.fleets[FLEET], miner.systems.fleet.ships);
    expect(computeFleetCargoCapacity(miner.systems.fleet.fleets[FLEET], miner.systems.fleet.ships, cargoSkillsOf(miner))).toBeCloseTo(minerBare);
  });

  it('the ore hold bonus enlarges the hold of mining hulls', () => {
    const miner = withShip('mining-frigate', 'mining', { 'ore-hold-capacity': 0.3 });
    const bare = computeFleetCargoCapacity(miner.systems.fleet.fleets[FLEET], miner.systems.fleet.ships);
    expect(computeFleetCargoCapacity(miner.systems.fleet.fleets[FLEET], miner.systems.fleet.ships, cargoSkillsOf(miner))).toBeCloseTo(bare * 1.3);
  });

  it('the haul speed bonus speeds haulers and hauling wings between systems, but not other ships', () => {
    const hauler = withShip('hauler', 'hauling', { 'haul-speed': 0.2 });
    const base = withShip('hauler', 'hauling');
    const fleet = hauler.systems.fleet.fleets[FLEET];
    expect(getShipTransitWarpBonus(hauler, hauler.systems.fleet.ships[SHIP], fleet) - getShipTransitWarpBonus(base, base.systems.fleet.ships[SHIP], base.systems.fleet.fleets[FLEET])).toBeCloseTo(0.2);
    const frigate = withShip('frigate', 'combat', { 'haul-speed': 0.2 });
    const plainFrigate = withShip('frigate', 'combat');
    expect(getShipTransitWarpBonus(frigate, frigate.systems.fleet.ships[SHIP], frigate.systems.fleet.fleets[FLEET])).toBeCloseTo(getShipTransitWarpBonus(plainFrigate, plainFrigate.systems.fleet.ships[SHIP], plainFrigate.systems.fleet.fleets[FLEET]));
  });
});

describe('scan and module bonuses', () => {
  it('scan bonuses strengthen exploration scans', () => {
    const plain = withShip('covert-ops', 'recon');
    const raised = withShip('covert-ops', 'recon', { 'scan-speed': 0.15, 'sensor-strength': 0.1 });
    const ratio = getFleetScanStrength(raised, raised.systems.fleet.fleets[FLEET]) / getFleetScanStrength(plain, plain.systems.fleet.fleets[FLEET]);
    expect(ratio).toBeCloseTo(1 + 0.15 + 0.1);
  });

  it('the module bonus raises fitted module effects', () => {
    const plain = fit(withShip('frigate', 'combat'), 'missile-launcher-i');
    const raised = fit(withShip('frigate', 'combat', { 'cpu-capacity': 0.2 }), 'missile-launcher-i');
    const plainBonus = fleetCombatBonuses(plain, plain.systems.fleet.fleets[FLEET]).shipBonus?.(plain.systems.fleet.ships[SHIP]) ?? 0;
    const raisedBonus = fleetCombatBonuses(raised, raised.systems.fleet.fleets[FLEET]).shipBonus?.(raised.systems.fleet.ships[SHIP]) ?? 0;
    expect(raisedBonus - plainBonus).toBeCloseTo(0.15 * 0.2);
  });
});
