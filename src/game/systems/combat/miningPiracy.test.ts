import { describe, expect, it } from 'vitest';
import { createInitialState } from '@/stores/initialState';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { generateNpcGroupsForSystem, resolveHoldAmbushes, securityWingShips } from '@/game/systems/combat/combat.logic';
import { MINING_RAID_INTERVAL_SECONDS } from '@/game/systems/combat/combat.config';
import { miningPirateRisk, settleHaulAmbushes, tickMiningRaids } from '@/game/systems/combat/piracy.logic';
import { getBeltsForSystem } from '@/game/systems/mining/mining.logic';
import { selectLeads } from '@/game/selectors/leads';
import type { GameState, ShipInstance, WingType } from '@/types/game.types';

const HOUR = MINING_RAID_INTERVAL_SECONDS * 1000;
const START = 1_700_000_000_000 - (1_700_000_000_000 % HOUR);
const MINER = 'fleet-miner';
const GUARD = 'fleet-guard';

interface WingSpec { type: WingType; hulls: string[]; mining?: boolean; cargo?: Record<string, number>; escortOf?: number }

function lowsecWithGroups(state: GameState): string {
  const system = generateGalaxy(state.galaxy.seed).find(s => s.security === 'lowsec' && generateNpcGroupsForSystem(state.galaxy.seed, s.id).length > 0 && getBeltsForSystem(s.id, state.galaxy.seed).length > 0);
  if (!system) throw new Error('no Dim space system with hostiles and belts');
  return system.id;
}

function addFleet(state: GameState, fleetId: string, name: string, wings: WingSpec[], systemId: string): void {
  const starter = state.systems.fleet.ships['ship-starter'];
  const template = state.systems.fleet.fleets['fleet-starter'];
  const belt = getBeltsForSystem(systemId, state.galaxy.seed)[0];
  const allIds: string[] = [];
  const builtWings = wings.map((wing, wingIndex) => {
    const shipIds = wing.hulls.map((hull, index) => {
      const id = `${fleetId}-ship-${wingIndex}-${index}`;
      const ship: ShipInstance = {
        ...structuredClone(starter), id, shipDefinitionId: hull, fleetId, systemId, hullDamage: 0, assignedPilotId: null, fleetOrder: null,
        activity: wing.mining ? 'mining' : 'idle',
        assignedBeltId: wing.mining ? belt : undefined,
      };
      state.systems.fleet.ships[id] = ship;
      return id;
    });
    allIds.push(...shipIds);
    return { ...structuredClone(template.wings[0]), id: `${fleetId}-wing-${wingIndex}`, name: `${wing.type} wing`, type: wing.type, shipIds, cargoHold: wing.cargo ?? {}, escortWingId: null as string | null, isDispatched: false };
  });
  wings.forEach((wing, index) => {
    if (wing.escortOf !== undefined) builtWings[wing.escortOf].escortWingId = builtWings[index].id;
  });
  state.systems.fleet.fleets[fleetId] = {
    ...structuredClone(template), id: fleetId, name, shipIds: allIds, currentSystemId: systemId, commanderId: null, cargoHold: {}, wings: builtWings, fleetOrder: null,
  };
}

function base(): { state: GameState; lowsec: string } {
  const state = structuredClone(createInitialState());
  return { state, lowsec: lowsecWithGroups(state) };
}

function raidedHour(state: GameState, fleetId: string): { state: GameState; at: number } {
  let s = tickMiningRaids(state, START);
  for (let hour = 1; hour < 400; hour += 1) {
    const at = START + hour * HOUR;
    const before = s.systems.fleet.combatLog.length;
    const next = tickMiningRaids(s, at);
    if (next.systems.fleet.combatLog.length > before && next.systems.fleet.combatLog[0].fleetId === fleetId) return { state: next, at };
    s = next;
  }
  throw new Error('no raid in 400 hours');
}

describe('raids on mining fleets', () => {
  it('never raid in the first hour at work, nor in high security', () => {
    const { state } = base();
    addFleet(state, MINER, 'Ore Crew', [{ type: 'mining', hulls: ['mining-frigate'], mining: true }], 'home');
    state.systems.fleet.fleets[MINER].cargoHold = { ferrite: 100 };
    let s = state;
    for (let hour = 0; hour < 50; hour += 1) s = tickMiningRaids(s, START + hour * HOUR);
    expect(s.systems.fleet.combatLog).toHaveLength(0);
    expect(s.systems.fleet.fleets[MINER].cargoHold.ferrite).toBe(100);
  });

  it('take a quarter of the ore held at the belt from an unguarded fleet, without damage', () => {
    const { state, lowsec } = base();
    addFleet(state, MINER, 'Ore Crew', [{ type: 'mining', hulls: ['mining-frigate'], mining: true }], lowsec);
    state.systems.fleet.fleets[MINER].cargoHold = { ferrite: 400 };
    const { state: after } = raidedHour(state, MINER);
    const fleet = after.systems.fleet.fleets[MINER];
    expect(fleet.cargoHold.ferrite).toBe(300);
    expect(fleet.lastRaid).toMatchObject({ victory: false, unitsLost: 100 });
    expect(after.systems.fleet.combatLog[0].npcName).toMatch(/\(Raid\)$/);
    expect(after.systems.fleet.combatLog[0].cargoLost).toEqual({ ferrite: 100 });
    expect(after.systems.fleet.ships[`${MINER}-ship-0-0`].hullDamage).toBe(0);
  });

  it('are driven off by a strong security wing at the belt, which keeps the ore and earns the bounty', () => {
    const { state, lowsec } = base();
    addFleet(state, MINER, 'Ore Crew', [{ type: 'mining', hulls: ['mining-frigate'], mining: true }, { type: 'combat', hulls: Array(12).fill('cruiser') }], lowsec);
    state.systems.fleet.fleets[MINER].cargoHold = { ferrite: 400 };
    const credits = state.resources.credits ?? 0;
    const { state: after } = raidedHour(state, MINER);
    const fleet = after.systems.fleet.fleets[MINER];
    expect(fleet.cargoHold.ferrite).toBe(400);
    expect(fleet.lastRaid?.victory).toBe(true);
    expect((after.resources.credits ?? 0) - credits).toBe(fleet.lastRaid?.bountyEarned);
  });

  it('price the risk at the belt, and price it away with enough guards', () => {
    const { state, lowsec } = base();
    addFleet(state, MINER, 'Ore Crew', [{ type: 'mining', hulls: ['mining-frigate'], mining: true }], lowsec);
    const risk = miningPirateRisk(state, MINER, 0, START);
    expect(risk?.lossShare).toBeGreaterThan(0);
    expect(miningPirateRisk(state, MINER, 10_000, START)?.lossShare).toBe(0);
  });
});

describe('ore hauled home through pirate space', () => {
  it('is settled when a self-hauling fleet reaches HQ, and its laden path is cleared', () => {
    const { state, lowsec } = base();
    const home = state.systems.factions.homeStationSystemId ?? 'home';
    addFleet(state, MINER, 'Ore Crew', [{ type: 'mining', hulls: ['mining-frigate'] }], home);
    state.systems.fleet.fleets[MINER].cargoHold = { ferrite: 400 };
    state.systems.fleet.fleets[MINER].ladenPath = [lowsec, home];
    let ambushedAt = -1;
    for (let minute = 0; minute < 2000 && ambushedAt < 0; minute += 1) {
      const probe = resolveHoldAmbushes(state, MINER, [lowsec, home], { ferrite: 400 }, securityWingShips, `${MINER}|${minute}`, START);
      if (probe.reports.length > 0) ambushedAt = minute;
    }
    const after = settleHaulAmbushes(state, ambushedAt * 60_000);
    const fleet = after.systems.fleet.fleets[MINER];
    expect(fleet.ladenPath).toBeNull();
    expect(fleet.cargoHold.ferrite).toBe(300);
    expect(fleet.lastRaid?.unitsLost).toBe(100);
  });

  it('lets a hauling wing escort drive off pirates on the way to HQ', () => {
    const { state, lowsec } = base();
    const home = state.systems.factions.homeStationSystemId ?? 'home';
    addFleet(state, MINER, 'Ore Crew', [
      { type: 'hauling', hulls: ['hauler'], cargo: { ferrite: 400 } },
      { type: 'combat', hulls: Array(12).fill('cruiser'), escortOf: 0 },
    ], home);
    const fleet = state.systems.fleet.fleets[MINER];
    fleet.currentSystemId = lowsec;
    fleet.wings[0] = { ...fleet.wings[0], isDispatched: true, haulingOriginSystemId: lowsec, ladenPath: [lowsec, home] };
    let after = state;
    for (let minute = 0; minute < 2000; minute += 1) {
      after = settleHaulAmbushes(state, minute * 60_000);
      if (after.systems.fleet.fleets[MINER].lastRaid) break;
    }
    const settled = after.systems.fleet.fleets[MINER];
    expect(settled.lastRaid?.victory).toBe(true);
    expect(settled.wings[0].cargoHold.ferrite).toBe(400);
    expect(settled.wings[0].ladenPath).toBeNull();
  });
});

describe('guard leads for miners', () => {
  it('offer an idle combat fleet to guard a fleet mining in pirate space', () => {
    const { state, lowsec } = base();
    addFleet(state, MINER, 'Ore Crew', [{ type: 'mining', hulls: ['mining-frigate', 'mining-frigate'], mining: true }], lowsec);
    addFleet(state, GUARD, 'Guard Fleet', [{ type: 'combat', hulls: Array(12).fill('cruiser') }], 'home');
    const lead = selectLeads(state, generateGalaxy(state.galaxy.seed), new Set(), 50).find(candidate => candidate.order.type === 'escort');
    expect(lead?.title).toBe('Guard Ore Crew');
    expect(lead?.order).toEqual({ type: 'escort', fleetId: GUARD, targetFleetId: MINER });
    expect(lead?.payoff?.unit).toBe('isk-hour');
    expect(lead?.payoff?.amount).toBeGreaterThan(0);
  });
});
