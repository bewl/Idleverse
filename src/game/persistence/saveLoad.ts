import type { SaveFile, GameState } from '@/types/game.types';
import { SAVE_VERSION } from '@/game/balance/constants';
import { dropLegacyBeltKeys } from '@/game/systems/mining/beltKeys';
import { withPublicCharts } from '@/game/galaxy/charted';
import { PILOT_SKILLS } from '@/game/systems/fleet/pilotSkills.config';
import { licencesFromSkills } from '@/game/licences/fromSkills';

const SAVE_KEY = 'idleverse-save';

export function saveGame(state: GameState): void {
  const save: SaveFile = {
    version: SAVE_VERSION,
    savedAt: Date.now(),
    state,
  };
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch (e) {
    console.error('[Idleverse] Failed to save game:', e);
  }
}

function dropRetiredSkills(skills: { levels?: Record<string, number>; queue?: Array<{ skillId: string }>; activeSkillId?: string | null; activeProgress?: number } | undefined): void {
  if (!skills) return;
  for (const skillId of Object.keys(skills.levels ?? {})) {
    if (!PILOT_SKILLS[skillId]) delete skills.levels![skillId];
  }
  if (Array.isArray(skills.queue)) skills.queue = skills.queue.filter(entry => !!PILOT_SKILLS[entry.skillId]);
  if (skills.activeSkillId && !PILOT_SKILLS[skills.activeSkillId]) {
    skills.activeSkillId = null;
    skills.activeProgress = 0;
  }
}

function takeOverOldSkills(state: GameState | undefined): void {
  const systems = state?.systems as (GameState['systems'] & { skills?: { levels?: Record<string, number> } }) | undefined;
  if (!state || !systems) return;
  if (!state.licences) state.licences = licencesFromSkills(systems.skills?.levels ?? {});
  delete systems.skills;
  if (state.history?.events) state.history.events = state.history.events.filter(event => (event.kind as string) !== 'skill');
  for (const entry of state.notifications?.entries ?? []) if ((entry.focusTarget?.panelId as string) === 'skills') delete entry.focusTarget;
}

export function loadGame(): SaveFile | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const save = JSON.parse(raw) as SaveFile;
    if (typeof save.version !== 'number') return null;
    // Migrate: ensure all pilots have commandSkills (FC-2)
    takeOverOldSkills(save.state);
    const fleetState = save.state?.systems?.fleet;
    if (fleetState) {
      for (const pilot of Object.values(fleetState.pilots ?? {}) as any[]) {
        dropRetiredSkills(pilot.skills);
        if (!pilot.commandSkills) {
          pilot.commandSkills = { levels: {}, queue: [], activeSkillId: null, activeProgress: 0 };
        }
      }
      for (const fleet of Object.values(fleetState.fleets ?? {}) as any[]) {
        if (!('commanderId' in fleet)) {
          fleet.commanderId = null;
        }
        if (!Array.isArray(fleet.wings)) {
          fleet.wings = [];
        }
        for (const wing of fleet.wings) {
          if (!('commanderId' in wing)) {
            wing.commanderId = null;
          }
          if (!wing.cargoHold) {
            wing.cargoHold = {};
          }
          if (!('lastEscortCombatAt' in wing)) {
            wing.lastEscortCombatAt = 0;
          }
        }
      }
    }
    const factionsState = save.state?.systems?.factions as (GameState['systems']['factions'] & {
      homeStationSystemId?: string | null;
      registeredStations?: string[];
    }) | undefined;
    if (factionsState) {
      if (!Array.isArray(factionsState.registeredStations)) {
        factionsState.registeredStations = [];
      }
      if (factionsState.homeStationId && !factionsState.registeredStations.includes(factionsState.homeStationId)) {
        factionsState.registeredStations.push(factionsState.homeStationId);
      }
      if (typeof factionsState.homeStationSystemId === 'undefined') {
        factionsState.homeStationSystemId = null;
      }
      if (!factionsState.outposts || typeof factionsState.outposts !== 'object') {
        factionsState.outposts = {};
      }
      for (const [systemId, outpost] of Object.entries(factionsState.outposts) as Array<[string, any]>) {
        if (!outpost) continue;
        if (!('id' in outpost) || typeof outpost.id !== 'string' || outpost.id.length === 0) {
          outpost.id = `outpost-${systemId}`;
        }
      }
    }
    const galaxyState = save.state?.galaxy;
    if (galaxyState && typeof galaxyState.seed === 'number') {
      galaxyState.visitedSystems = withPublicCharts(galaxyState.seed, galaxyState.visitedSystems ?? {});
    }
    const miningState = save.state?.systems?.mining;
    if (miningState) {
      miningState.beltPool = dropLegacyBeltKeys(miningState.beltPool);
      miningState.beltRespawnAt = dropLegacyBeltKeys(miningState.beltRespawnAt);
    }
    for (const ship of Object.values(save.state?.systems?.fleet?.ships ?? {})) {
      if (ship && ship.activity === 'mining' && !ship.assignedBeltId) ship.activity = 'idle';
    }
    if (!save.state.notifications || !Array.isArray(save.state.notifications.entries)) {
      save.state.notifications = { entries: [] };
    }
    if (!save.state.systems?.market || typeof save.state.systems.market !== 'object') {
      save.state.systems.market = {
        prices: {},
        lastTickAt: save.savedAt ?? Date.now(),
        autoSell: {},
        lifetimeSold: {},
        lifetimeBought: {},
      };
    } else {
      if (!save.state.systems.market.prices || typeof save.state.systems.market.prices !== 'object') {
        save.state.systems.market.prices = {};
      }
      if (typeof save.state.systems.market.lastTickAt !== 'number') {
        save.state.systems.market.lastTickAt = save.savedAt ?? Date.now();
      }
      if (!save.state.systems.market.autoSell || typeof save.state.systems.market.autoSell !== 'object') {
        save.state.systems.market.autoSell = {};
      }
      if (!save.state.systems.market.lifetimeSold || typeof save.state.systems.market.lifetimeSold !== 'object') {
        save.state.systems.market.lifetimeSold = {};
      }
      if (!save.state.systems.market.lifetimeBought || typeof save.state.systems.market.lifetimeBought !== 'object') {
        save.state.systems.market.lifetimeBought = {};
      }
    }
    if (!save.state.systems?.rewards || typeof save.state.systems.rewards !== 'object') {
      save.state.systems.rewards = {
        inventory: [],
        history: [],
        discoveredDefinitionIds: {},
      };
    } else {
      if (!Array.isArray(save.state.systems.rewards.inventory)) {
        save.state.systems.rewards.inventory = [];
      }
      if (!Array.isArray(save.state.systems.rewards.history)) {
        save.state.systems.rewards.history = [];
      }
      if (!save.state.systems.rewards.discoveredDefinitionIds || typeof save.state.systems.rewards.discoveredDefinitionIds !== 'object') {
        save.state.systems.rewards.discoveredDefinitionIds = {};
      }
      for (const item of save.state.systems.rewards.inventory as any[]) {
        if (!item || typeof item !== 'object') continue;
        if (typeof item.quantity !== 'number') {
          item.quantity = 1;
        }
        if (typeof item.stackable !== 'boolean') {
          item.stackable = false;
        }
        if (!item.source || typeof item.source !== 'object') {
          item.source = {
            type: 'combat',
            id: 'legacy-save',
            name: 'Legacy Reward',
            acquiredAt: save.savedAt ?? Date.now(),
          };
        }
      }
    }
    delete (save.state as GameState & { tutorial?: unknown }).tutorial;
    return save;
  } catch (e) {
    console.error('[Idleverse] Failed to load game:', e);
    return null;
  }
}

/**
 * <summary>Copies the stored save, as it is, to a backup slot named after its version, so a save that can no longer load is kept rather than overwritten.</summary>
 * <param name="version">The version of the stored save.</param>
 */
export function backUpSave(version: number): void {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) localStorage.setItem(`${SAVE_KEY}-backup-v${version}`, raw);
  } catch (e) {
    console.error('[Idleverse] Failed to back up save:', e);
  }
}

export function deleteSave(): void {
  localStorage.removeItem(SAVE_KEY);
}
