import { noteEvents, noteIsk, saleSource, withHistory } from '@/game/history/ledger';
import { create } from 'zustand';
import { useUiStore } from '@/stores/uiStore';
import type { GameState, NotificationEntry, OfflineSummary, ManufacturingJob, ReprocessingJob, FleetActivity, PilotTrainingFocus, TradeRouteMode, WingType } from '@/types/game.types';
import type { FactionId, RouteSecurityFilter } from '@/types/faction.types';
import type { GalaxyState } from '@/types/galaxy.types';
import { createInitialState } from './initialState';
import { runTick } from '@/game/core/tickRunner';
import { MANUFACTURING_RECIPES, BLUEPRINT_DEFINITIONS } from '@/game/systems/manufacturing/manufacturing.config';
import { copyRunsLeft, getResearchTimeForLevel, copyWork, getMaxResearchSlots } from '@/game/systems/manufacturing/manufacturing.logic';
import { buildsTech, markBought, maxCopyRuns } from '@/game/tree/industrialistRules';
import { treeValue } from '@/game/tree/effects';
import { ORE_BELTS, MINING_UPGRADES } from '@/game/systems/mining/mining.config';
import { CORP_BASE_MODIFIERS } from '@/game/licences/corpBase';
import { buyLicence, holds, licenceUnlocks, meets } from '@/game/licences/licences.logic';
import type { LicenceId } from '@/types/licence.types';
import { OLDEST_LOADABLE_SAVE_VERSION, upgradeCost } from '@/game/balance/constants';
import { saveGame, loadGame, deleteSave, backUpSave } from '@/game/persistence/saveLoad';
import { processOfflineProgress } from '@/game/offline/offlineCalc';
import { playManufacturingComplete } from '@/game/audio/soundEvents';
import { getTriggeredRecruitmentDirectives } from '@/game/progression/recruitmentAdvisor';
import { appendNotificationEntries, buildTickNotifications, npcCorpNewsEntries } from '@/game/notifications/notification.logic';
import {
  availableStock,
  recordMarketTrade,
  calculateSellValue,
  getLocalPrice,
  getPurchaseQuote,
} from '@/game/systems/market/market.logic';
import { hireCourier, sellGoodsAt, sendFleetForGoods } from '@/game/systems/market/freight.logic';
import { depositGoods } from '@/game/systems/market/stationGoods';
import type { RouteLeg, TradeRoute, TradeRouteChange } from '@/types/game.types';
import type { CharterPlan, DesignTrait } from '@/types/paths.types';
import { buyPoint, nameCapital, openCharter, setPlan } from '@/game/paths/charters';
import { closedToTrade } from '@/game/paths/charter.rules';
import { sellableUnits } from '@/game/paths/bound';
import { claimPocket } from '@/game/paths/pairs';
import { routeSlotsLeft, startSupplyLine } from '@/game/paths/supplyLines';
import { assaultStronghold } from '@/game/paths/strongholds';
import { dropChain } from '@/game/paths/chains';
import { sendToChart, settleChart } from '@/game/paths/charts';
import { callBack, startExpedition } from '@/game/paths/expeditions';
import { withTreeModifiers } from '@/game/tree/effects';
import { clearTree, startTreeAt, takeBackSkill, takeSkill, withCurrentShape, withPastXp } from '@/game/tree/build';
import { addPartner, deliverToPartner, dropPartner, withRouteLegs } from '@/game/paths/partners';
import { countDesignSales, createDesign, removeDesign, syncDesigns } from '@/game/paths/designs';
import { BATCH_SIZE_BASE } from '@/game/systems/reprocessing/reprocessing.config';
import { getSystemById, getSystemBeltIds, generateGalaxy, systemDistance } from '@/game/galaxy/galaxy.gen';
import { calcWarpDuration } from '@/game/galaxy/travel.logic';
import {
  deployShip,
  recallShip,
  assignPilotToShip,
  setShipActivity,
  fitModule,
  removeModule,
  createPlayerFleet,
  disbandPlayerFleet,
  addShipToFleet,
  removeShipFromFleet,
  renamePlayerFleet,
  setShipRoleInState,
  setFleetDoctrineInState,
  repairShipInState,
} from '@/game/systems/fleet/fleet.logic';
import {
  issuePatrolOrderInState,
  huntLeaderInState,
  issueCombatRaidOrderInState,
  cancelCombatOrderInState,
} from '@/game/systems/combat/combat.logic';
import {
  issueFleetOrder,
  cancelFleetOrder,
  issueFleetGroupOrder,
  cancelFleetGroupOrder,
} from '@/game/systems/fleet/fleet.orders';
import { adjustRep, dockAtStation, undockFromStation, getStationInSystem } from '@/game/systems/factions/faction.logic';
import { getOutpostDisplayName, getOutpostId } from '@/game/systems/factions/faction.logic';
import { advancePost, tradingPostSystems } from '@/game/systems/factions/posts';
import {
  enqueuePilotSkill,
  dequeuePilotSkill,
} from '@/game/systems/fleet/pilot.logic';
import { generatePilot, generateRecruitmentOffers } from '@/game/systems/fleet/fleet.gen';
import { COMMANDER_SKILL_DEFINITIONS } from '@/game/systems/fleet/commander.config';
import { assignWingToMiningBelt, dispatchHaulerWing, getFleetStoredCargo, getHaulingWings, getOperationalFleetShipIds, hasDispatchedHaulingWing } from '@/game/systems/fleet/wings.logic';
import { contactFromDataSite, contactFromTrade, type NpcCorpNews } from '@/game/systems/corporations/npcCorpLife';
import { jumpWormhole, workSite } from '@/game/systems/fleet/sites.logic';
import { sendFleetToMine } from '@/game/systems/fleet/arrival.logic';
import { createUnfoundedState, foundCorporation, type FoundingChoice } from '@/game/focus/founding';
import type { FocusId } from '@/game/focus/focus.config';
import { withFocusToggled } from '@/game/paths/focuses';
import { repayLoan, takeLoan } from '@/game/paths/credit';
import { acceptContract, deliverContract, dropContract, sendOnContract } from '@/game/paths/contracts';
import { withRoamAnchor } from '@/game/systems/fleet/roaming.logic';
import { systemById } from '@/game/galaxy/jumpGraph';

/** <summary>Drops the price-pressure record that saves kept before markets tracked stock.</summary> */
function withoutLegacyPressure(galaxy: GalaxyState & { systemPressure?: unknown }): GalaxyState {
  const rest = { ...galaxy };
  delete rest.systemPressure;
  return rest;
}

/** <summary>The state after contact with NPC corporations, with an Activity entry for each one it identified.</summary> */
function withCorpNews({ state, news }: { state: GameState; news: NpcCorpNews[] }): GameState {
  if (news.length === 0) return state;
  return { ...state, notifications: { entries: appendNotificationEntries(state.notifications.entries, npcCorpNewsEntries(state, news)) } };
}

/** <summary>Sets or clears the fleet a fleet is waiting to join as its security wing; a fleet given any other order stops waiting to join and stops charting.</summary> */
function withJoinTarget(state: GameState, fleetId: string, targetFleetId: string | null): GameState {
  const fleet = state.systems.fleet.fleets[fleetId];
  if (!fleet || ((fleet.joinFleetId ?? null) === targetFleetId && !fleet.chartingKey)) return state;
  return { ...state, systems: { ...state.systems, fleet: { ...state.systems.fleet, fleets: { ...state.systems.fleet.fleets, [fleetId]: { ...fleet, joinFleetId: targetFleetId, chartingKey: undefined, ...(targetFleetId ? { isScanning: false, surveyAnchorId: undefined } : {}) } } } } };
}

// ─── Store interface ───────────────────────────────────────────────────────

interface GameStore {
  state: GameState;
  offlineSummary: OfflineSummary | null;

  // Core loop
  tick: (deltaSeconds: number) => void;

  // Mining
  toggleMiningBelt: (beltId: string) => void;
  purchaseMiningUpgrade: (upgradeId: string) => void;
  haulOreHold: () => void;

  /** <summary>Buys the next step of a licence.</summary> */
  buyLicence: (id: LicenceId) => boolean;

  // Manufacturing
  queueManufacturing: (recipeId: string, quantity: number) => boolean;
  queueManufacturingWithBpc: (recipeId: string, quantity: number, blueprintId: string) => boolean;
  cancelManufacturingJob: (index: number) => void;
  prioritizeManufacturingJob: (index: number) => void;

  // Blueprint Research & Copy
  researchBlueprint: (blueprintId: string) => boolean;
  cancelResearchJob: (jobId: string) => void;
  copyBlueprint: (blueprintId: string, runs: number) => boolean;
  cancelCopyJob: (jobId: string) => void;

  // Reprocessing
  queueReprocessing: (oreId: string, amount: number) => boolean;
  cancelReprocessingJob: (index: number) => void;
  toggleAutoReprocess: (oreId: string) => void;
  setAutoThreshold: (oreId: string, amount: number) => void;

  // Market
  sellResource: (resourceId: string, amount: number, systemId?: string) => boolean;
  /** <summary>Buys goods at a visited system's market. They wait at that station; bought at HQ, they go straight into the hangar.</summary> */
  buyResourceFromSystem: (resourceId: string, systemId: string, amount: number) => boolean;
  /** <summary>Sells goods waiting at a station to the market there.</summary> */
  sellStationGoods: (systemId: string, resourceId: string, units: number) => boolean;
  /** <summary>Pays a courier to take goods waiting at a station to HQ or another visited station.</summary> */
  hireCourier: (fromSystemId: string, toSystemId: string, resourceIds: string[]) => boolean;
  /** <summary>Sends a fleet to collect goods waiting at a station and bring them to HQ or another visited station.</summary> */
  sendFleetForGoods: (fleetId: string, fromSystemId: string, toSystemId: string, resourceIds: string[]) => boolean;
  sellAll: (resourceId: string) => boolean;
  toggleAutoSell: (resourceId: string) => void;
  setAutoSellThreshold: (resourceId: string, amount: number) => void;

  // Pilot
  renamePilot: (name: string) => void;
  /** Rename the corp. Preferred over the legacy renamePilot. */
  renameCorpName: (name: string) => void;
  /** <summary>Starts a new game for the corporation the player described. Replaces the current game.</summary> */
  foundCorporation: (choice: FoundingChoice) => void;
  /** <summary>Turns a focus on or off, which steers Next moves and which licences cost less. With room for one focus, it replaces the current one.</summary> */
  toggleCorpFocus: (focus: FocusId) => boolean;
  /** <summary>Notes that HQ is being looked at now, for its "Since last visit" period.</summary> */
  markHqSeen: () => void;
  /** <summary>Borrows marks on one of the terms on offer.</summary> */
  takeLoan: (amount: number, hours: number) => boolean;
  /** <summary>Pays a loan back before its date.</summary> */
  repayLoan: (loanId: string) => boolean;
  /** <summary>Takes a contract off the board, with the fleet that guards or delivers when it needs one.</summary> */
  acceptContract: (offerId: string, fleetId: string | null) => boolean;
  /** <summary>Puts another fleet on a taken contract.</summary> */
  sendOnContract: (contractId: string, fleetId: string) => boolean;
  /** <summary>Hands over what is in stock for an order.</summary> */
  deliverContract: (contractId: string) => boolean;
  /** <summary>Gives up a taken contract.</summary> */
  dropContract: (contractId: string) => boolean;
  /** <summary>Sends a fleet after a named leader.</summary> */
  huntLeader: (fleetId: string, leaderId: string) => boolean;
  /** <summary>Sends a fleet to assault a stronghold.</summary> */
  assaultStronghold: (fleetId: string, holdId: string) => boolean;
  /** <summary>Stops following a site chain.</summary> */
  dropChain: (chainId: string) => boolean;
  /** <summary>Sends a fleet to chart every system of a constellation.</summary> */
  chartConstellation: (fleetId: string, chartKey: string) => boolean;
  /** <summary>Sells or keeps a finished star chart.</summary> */
  settleChart: (chartKey: string, fate: 'sold' | 'kept') => boolean;
  /** <summary>Sends a fleet through a wormhole.</summary> */
  startExpedition: (fleetId: string, doorId: string, depth: number, supplies: number) => boolean;
  /** <summary>Turns an expedition around.</summary> */
  turnBack: (expeditionId: string) => boolean;
  /** <summary>Picks where a skill tree build starts and takes back every point spent in it.</summary> */
  startSkillTree: (path: FocusId, start: number) => boolean;
  /** <summary>Spends points on a skill and on everything along the cheapest way to it.</summary> */
  takeSkill: (path: FocusId, node: number) => boolean;
  /** <summary>Takes back a skill and all that hang on it.</summary> */
  takeBackSkill: (path: FocusId, node: number) => boolean;
  /** <summary>Takes back every point in a skill tree.</summary> */
  clearSkillTree: (path: FocusId) => boolean;
  /** <summary>Makes an identified corporation a trading partner.</summary> */
  addPartner: (corpId: string) => boolean;
  /** <summary>Ends a partnership.</summary> */
  dropPartner: (corpId: string) => boolean;
  /** <summary>Hands a partner today's goods from HQ stock.</summary> */
  deliverToPartner: (corpId: string) => boolean;
  /** <summary>Saves a new ship design.</summary> */
  createDesign: (name: string, hullId: string, traits: readonly DesignTrait[]) => boolean;
  /** <summary>Removes a ship design that is not in use.</summary> */
  removeDesign: (designId: string) => boolean;
  /** <summary>Sets the runs a trade route flies in turn; fewer than two makes it an ordinary route again.</summary> */
  setRouteLegs: (routeId: string, legs: readonly RouteLeg[]) => boolean;
  /** <summary>Starts a supply line that buys inputs, builds a recipe and sells the goods.</summary> */
  startSupplyLine: (fleetId: string, recipeId: string) => boolean;
  /** <summary>Claims a scanned ore pocket, which turns the system's best belt rich.</summary> */
  claimPocket: (systemId: string) => boolean;
  /** <summary>Opens a charter over a region with a working Outpost.</summary> */
  openCharter: (regionIndex: number) => boolean;
  /** <summary>Buys a charter its next point.</summary> */
  buyCharterPoint: (regionIndex: number) => boolean;
  /** <summary>Sets how a charter's points are spent.</summary> */
  setCharterPlan: (regionIndex: number, plan: CharterPlan) => boolean;
  /** <summary>Makes a chartered region the Capital.</summary> */
  nameCapital: (regionIndex: number) => boolean;
  setAudioEnabled: (enabled: boolean) => void;
  setMasterVolume: (volume: number) => void;

  // Fleet
  deployShip: (hullId: string, customName?: string) => boolean;
  recallShip: (shipId: string) => boolean;
  assignPilotToShip: (pilotId: string, shipId: string | null) => boolean;
  setShipActivity: (shipId: string, activity: FleetActivity, assignedBeltId?: string) => boolean;
  repairShip: (shipId: string) => boolean;
  fitModule: (shipId: string, slotType: 'high' | 'mid' | 'low', moduleId: string) => boolean;
  removeModule: (shipId: string, slotType: 'high' | 'mid' | 'low', index: number) => boolean;
  addPilotSkillToQueue: (pilotId: string, skillId: string, targetLevel: 1 | 2 | 3 | 4 | 5) => boolean;
  removePilotSkillFromQueue: (pilotId: string, index: number) => void;
  setPilotTrainingFocus: (pilotId: string, focus: PilotTrainingFocus | null) => void;
  hirePilot: (offerId: string) => boolean;
  refreshRecruitmentOffers: () => void;
  renamePilotCharacter: (pilotId: string, name: string) => void;
  issueFleetOrder: (shipId: string, destinationId: string, securityFilter?: RouteSecurityFilter, pauseOnArrival?: boolean) => boolean;
  cancelFleetOrder: (shipId: string) => boolean;
  createPlayerFleet: (name: string, shipIds: string[], firstWing?: { name: string; type: WingType }) => string | null;
  disbandPlayerFleet: (fleetId: string) => boolean;
  addShipToFleet: (fleetId: string, shipId: string) => boolean;
  removeShipFromFleet: (fleetId: string, shipId: string) => boolean;
  renamePlayerFleet: (fleetId: string, name: string) => boolean;
  movePlayerFleet: (fleetId: string, direction: 'up' | 'down') => void;
  issueFleetGroupOrder: (fleetId: string, destinationId: string, securityFilter?: RouteSecurityFilter, pauseOnArrival?: boolean) => boolean;
  cancelFleetGroupOrder: (fleetId: string) => boolean;
  haulFleetToHQ: (fleetId: string) => boolean;
  dispatchHaulingWingToHQ: (fleetId: string, wingId?: string) => boolean;
  setShipRole: (shipId: string, role: import('@/types/game.types').ShipRole) => boolean;
  setFleetDoctrine: (fleetId: string, doctrine: import('@/types/game.types').FleetDoctrine) => boolean;
  issuePatrolOrder: (fleetId: string, systemId?: string) => boolean;
  /** <summary>Sends a fleet to join another as its security wing: it flies to where the other fleet loads its trade route, or to where it is now, and the two merge once both are stopped there.</summary> */
  sendFleetToJoin: (fleetId: string, targetFleetId: string) => boolean;
  issueCombatRaidOrder: (fleetId: string, npcGroupId: string) => boolean;
  cancelCombatOrder: (fleetId: string) => boolean;
  createFleetWing: (fleetId: string, type: WingType, name: string) => boolean;
  renameFleetWing: (fleetId: string, wingId: string, name: string) => boolean;
  deleteFleetWing: (fleetId: string, wingId: string) => boolean;
  designateWingCommander: (fleetId: string, wingId: string, pilotId: string | null) => boolean;
  assignShipToWing: (fleetId: string, shipId: string, wingId: string | null) => boolean;
  setWingEscort: (fleetId: string, wingId: string, escortWingId: string | null) => boolean;
  assignWingToMiningBelt: (fleetId: string, wingId: string, beltId: string) => boolean;

  // Trade routes
  createTradeRoute: (params: {
    name: string;
    fleetId: string;
    fromSystemId: string;
    toSystemId: string;
    resourceId: string;
    amountPerRun: number;
    mode?: TradeRouteMode;
    pickFromPost?: boolean;
    dropAtPost?: boolean;
  }) => boolean;
  deleteTradeRoute: (routeId: string) => void;
  toggleTradeRoute:  (routeId: string) => void;
  /** <summary>Changes what a trade route carries and where it buys and sells, from the next time its fleet is empty.</summary> */
  changeTradeRoute: (routeId: string, change: TradeRouteChange) => boolean;
  setTradeRouteAutoPause: (routeId: string, autoPause: boolean) => void;
  setTradeRouteHop: (routeId: string, end: 'pickFromPost' | 'dropAtPost', on: boolean) => void;

  // Factions
  adjustReputation: (factionId: FactionId, delta: number) => void;
  dockAtStation: (stationId: string) => boolean;
  undockFromStation: () => void;
  registerWithStation: (stationId: string) => boolean;
  /** Register a station as HQ. Stores both the station ID and its system ID for fast lookup. */
  setHomeStation: (stationId: string, systemId: string) => void;
  deployPOS: (systemId: string) => boolean;
  advancePost: (systemId: string) => boolean;

  // Galaxy / Travel
  /** Begin a warp jump to another system. Returns false if already in warp or same system. */
  initiateWarp: (toSystemId: string) => boolean;
  /** Cancel a warp in progress (only if not yet past the point of no return -- 50% progress). */
  cancelWarp: () => void;
  /** Mark a system as scanned (reveals all body details). */
  scanSystem: (systemId: string) => void;
  /** Global galaxy selector helper — reads galaxy from state. */
  getGalaxy: () => ReturnType<typeof generateGalaxy>;

  // Exploration
  /** Toggle a fleet's scanning mode. Scanning fleets reveal anomalies each tick. */
  setFleetScanning: (fleetId: string, scanning: boolean) => boolean;
  /** <summary>Works a revealed data, relic or hideout with a fleet in its system. Archives and ruins need their licences, and hideouts a fleet that beats the guardians.</summary> */
  lootSite: (fleetId: string, anomalyId: string) => boolean;
  /** <summary>Mines out a revealed ore pocket with a fleet in its system; the ore goes to the corp.</summary> */
  activateOrePocket: (fleetId: string, anomalyId: string) => boolean;
  /** <summary>Takes a free fleet through a revealed wormhole in its system, charting the far side.</summary> */
  jumpWormhole: (fleetId: string, anomalyId: string) => boolean;
  /** <summary>Sends a fleet to a system to scan it and work its sites; a fleet already there starts at once.</summary> */
  exploreSystem: (fleetId: string, systemId: string) => boolean;
  /** <summary>Sends a fleet to mine a belt in another system; its wing starts on the belt when the fleet arrives, or at once when it is already there.</summary> */
  sendFleetToMine: (fleetId: string, wingId: string, beltId: string, systemId: string) => boolean;

  // Fleet Commander
  /** Designate a pilot (who must be in the fleet) as Fleet Commander. Pass null to remove. */
  designateFleetCommander: (fleetId: string, pilotId: string | null) => boolean;
  /** Add a command skill to a pilot's commander training queue. */
  queueCommanderSkill: (pilotId: string, skillId: string, targetLevel: 1 | 2 | 3 | 4 | 5) => boolean;
  /** Remove an entry from a pilot's commander skill training queue by index. */
  removeCommanderSkillFromQueue: (pilotId: string, index: number) => void;

  // Persistence
  saveToStorage: () => void;
  loadFromStorage: () => void;
  reconcileElapsedTime: (showSummary?: boolean) => void;
  dismissOfflineSummary: () => void;
  clearSave: () => void;
  markNotificationRead: (notificationId: string) => void;
  markAllNotificationsRead: () => void;
  archiveNotification: (notificationId: string) => void;
  restoreNotification: (notificationId: string) => void;
  archiveReadNotifications: () => void;
}

// ─── Store ─────────────────────────────────────────────────────────────────

const RETURN_SUMMARY_MIN_SECONDS = 300;

function applyTo(set: (next: { state: GameState }) => void, get: () => { state: GameState }, change: (state: GameState) => GameState | null): boolean {
  const next = change(get().state);
  if (next) set({ state: next });
  return next !== null;
}

export const useGameStore = create<GameStore>((set, get) => ({
  state: createUnfoundedState(),
  offlineSummary: null,

  // ── Core loop ────────────────────────────────────────────────────────────

  tick: (deltaSeconds) => {
    const previousState = get().state;
    let tickResult = runTick(previousState, deltaSeconds);
    let { newState, completedManufacturing } = tickResult;

    const directives = getTriggeredRecruitmentDirectives(previousState, newState);
    if (directives.length > 0) {
      let recruitmentOffers = [...newState.systems.fleet.recruitmentOffers];
      const recruitmentMilestones = { ...(newState.systems.fleet.recruitmentMilestones ?? {}) };
      let epochBase = recruitmentOffers.length + Object.keys(recruitmentMilestones).length;

      for (const directive of directives) {
        if (recruitmentMilestones[directive.milestoneId]) continue;
        const generatedOffers = generateRecruitmentOffers(newState.galaxy.seed, epochBase, {
          focusSequence: directive.focusSequence,
          hiringCostRange: directive.hiringCostRange,
          source: 'milestone',
          sourceLabel: directive.sourceLabel,
          recommendationReason: directive.recommendationReason,
          milestoneId: directive.milestoneId,
        });
        epochBase += 1;
        recruitmentOffers = [...generatedOffers, ...recruitmentOffers].slice(0, 6);
        recruitmentMilestones[directive.milestoneId] = true;
      }

      newState = {
        ...newState,
        systems: {
          ...newState.systems,
          fleet: {
            ...newState.systems.fleet,
            recruitmentOffers,
            recruitmentMilestones,
          },
        },
      };
    }

    const notificationBatch = buildTickNotifications(previousState, newState, tickResult, directives);
    if (notificationBatch.entries.length > 0) {
      newState = {
        ...newState,
        notifications: {
          entries: appendNotificationEntries(newState.notifications.entries, notificationBatch.entries),
        },
      };
    }

    set({ state: newState });

    if (notificationBatch.toastIds.length > 0) {
      useUiStore.getState().queueNotificationToasts(notificationBatch.toastIds);
    }

    const completedManufacturingCount = Object.values(completedManufacturing).reduce((sum, qty) => sum + qty, 0);
    if (completedManufacturingCount > 0) {
      playManufacturingComplete(completedManufacturingCount);
    }
  },

  // ── Mining ───────────────────────────────────────────────────────────────

  toggleMiningBelt: (beltId) => {
    const { state } = get();
    const def = ORE_BELTS[beltId];
    if (!def) return;

    if (!meets(state, def.requiredLicence)) return;

    const current = state.systems.mining.targets[beltId] ?? false;
    set({
      state: {
        ...state,
        systems: {
          ...state.systems,
          mining: {
            ...state.systems.mining,
            targets: { ...state.systems.mining.targets, [beltId]: !current },
          },
        },
      },
    });
  },

  purchaseMiningUpgrade: (upgradeId) => {
    const { state } = get();
    const def = MINING_UPGRADES[upgradeId];
    if (!def) return;

    const currentLevel = state.systems.mining.upgrades[upgradeId] ?? 0;
    if (currentLevel >= def.maxLevel) return;

    const newResources = { ...state.resources };
    for (const [resourceId, baseAmount] of Object.entries(def.baseCost)) {
      const cost = upgradeCost(baseAmount, currentLevel);
      if ((newResources[resourceId] ?? 0) < cost) return;
      newResources[resourceId] = (newResources[resourceId] ?? 0) - cost;
    }

    set({
      state: {
        ...state,
        resources: newResources,
        systems: {
          ...state.systems,
          mining: {
            ...state.systems.mining,
            upgrades: { ...state.systems.mining.upgrades, [upgradeId]: currentLevel + 1 },
          },
        },
      },
    });
  },

  haulOreHold: () => {
    const { state } = get();
    const oreHold = state.systems.mining.oreHold ?? {};
    if (Object.keys(oreHold).length === 0) return;

    const newResources = { ...state.resources };
    for (const [resourceId, amount] of Object.entries(oreHold)) {
      if (amount > 0) {
        newResources[resourceId] = (newResources[resourceId] ?? 0) + amount;
      }
    }

    set({
      state: {
        ...state,
        resources: newResources,
        systems: {
          ...state.systems,
          mining: {
            ...state.systems.mining,
            oreHold: {},
            lastHaulAt: Date.now(),
          },
        },
      },
    });
  },

  buyLicence: (id) => applyTo(set, get, state => buyLicence(state, id)),

  // ── Manufacturing ────────────────────────────────────────────────────────

  queueManufacturing: (recipeId, quantity) => {
    const { state } = get();
    if (!state.unlocks['system-manufacturing']) return false;
    if (!state.systems.factions.homeStationId || !state.systems.factions.homeStationSystemId) return false;

    const recipe = MANUFACTURING_RECIPES[recipeId];
    if (!recipe || recipe.isTech2) return false;

    if (!meets(state, recipe.requiredLicence)) return false;

    const newResources = { ...state.resources };
    for (const [resourceId, amount] of Object.entries(recipe.inputs)) {
      const total = amount * quantity;
      if ((newResources[resourceId] ?? 0) < total) return false;
      newResources[resourceId] = (newResources[resourceId] ?? 0) - total;
    }

    const newJob: ManufacturingJob = { recipeId, progress: 0, quantity };
    set({
      state: {
        ...state,
        resources: newResources,
        systems: {
          ...state.systems,
          manufacturing: {
            ...state.systems.manufacturing,
            queue: [...state.systems.manufacturing.queue, newJob],
          },
        },
      },
    });
    return true;
  },

  cancelManufacturingJob: (index) => {
    const { state } = get();
    const job = state.systems.manufacturing.queue[index];
    if (!job) return;

    const recipe = MANUFACTURING_RECIPES[job.recipeId];
    const newResources = { ...state.resources };
    if (recipe) {
      for (const [resourceId, amount] of Object.entries(recipe.inputs)) {
        newResources[resourceId] = (newResources[resourceId] ?? 0) + Math.floor(amount * job.quantity * (0.5 + treeValue(state, 'refund')));
      }
    }

    set({
      state: {
        ...state,
        resources: newResources,
        systems: {
          ...state.systems,
          manufacturing: {
            ...state.systems.manufacturing,
            queue: state.systems.manufacturing.queue.filter((_, i) => i !== index),
          },
        },
      },
    });
  },

  prioritizeManufacturingJob: (index) => {
    const { state } = get();
    const queue = state.systems.manufacturing.queue;
    if (index <= 0 || index >= queue.length) return;
    const newQueue = [...queue];
    const [chosen] = newQueue.splice(index, 1);
    newQueue.unshift(chosen);
    set({
      state: {
        ...state,
        systems: {
          ...state.systems,
          manufacturing: { ...state.systems.manufacturing, queue: newQueue },
        },
      },
    });
  },

  queueManufacturingWithBpc: (recipeId, quantity, blueprintId) => {
    const { state } = get();
    if (!state.unlocks['system-manufacturing']) return false;
    if (!state.systems.factions.homeStationId || !state.systems.factions.homeStationSystemId) return false;

    const recipe = MANUFACTURING_RECIPES[recipeId];
    if (!recipe || !recipe.isTech2) return false;

    // Validate the BPC
    const bpc = state.systems.manufacturing.blueprints.find(b => b.id === blueprintId);
    if (!bpc || !buildsTech(state, bpc, recipeId)) return false;
    if (quantity < 1 || quantity > copyRunsLeft(state, bpc)) return false;

    if (!meets(state, recipe.requiredLicence)) return false;

    const newResources = { ...state.resources };
    for (const [resourceId, amount] of Object.entries(recipe.inputs)) {
      const total = amount * quantity;
      if ((newResources[resourceId] ?? 0) < total) return false;
      newResources[resourceId] = (newResources[resourceId] ?? 0) - total;
    }

    const newJob: ManufacturingJob = { recipeId, progress: 0, quantity, blueprintId };
    set({
      state: {
        ...state,
        resources: newResources,
        systems: {
          ...state.systems,
          manufacturing: {
            ...state.systems.manufacturing,
            queue: [...state.systems.manufacturing.queue, newJob],
          },
        },
      },
    });
    return true;
  },

  researchBlueprint: (blueprintId) => {
    const { state } = get();
    if (!state.systems.factions.homeStationId || !state.systems.factions.homeStationSystemId) return false;
    const mfg = state.systems.manufacturing;

    const bp = mfg.blueprints.find(b => b.id === blueprintId);
    if (!bp || bp.type !== 'original' || bp.isLocked) return false;
    if (bp.researchLevel >= 10) return false;

    if (!holds(state, 'blueprint-lab')) return false;

    // Check slot availability
    const usedSlots = mfg.researchJobs.length + mfg.copyJobs.length;
    const maxSlots  = getMaxResearchSlots(state);
    if (usedSlots >= maxSlots) return false;

    // Check datacore cost
    const def = BLUEPRINT_DEFINITIONS[bp.itemId];
    if (!def) return false;
    if ((state.resources[def.datacoreId] ?? 0) < 1) return false;

    const totalTime = getResearchTimeForLevel(bp.researchLevel);
    const jobId = `research-${blueprintId}-${Date.now()}`;

    set({
      state: {
        ...state,
        resources: { ...state.resources, [def.datacoreId]: (state.resources[def.datacoreId] ?? 0) - 1 },
        systems: {
          ...state.systems,
          manufacturing: {
            ...mfg,
            blueprints: mfg.blueprints.map(b => b.id === blueprintId ? { ...b, isLocked: true } : b),
            researchJobs: [
              ...mfg.researchJobs,
              { id: jobId, blueprintId, targetLevel: bp.researchLevel + 1, progress: 0, totalTime },
            ],
          },
        },
      },
    });
    return true;
  },

  cancelResearchJob: (jobId) => {
    const { state } = get();
    const mfg = state.systems.manufacturing;
    const job = mfg.researchJobs.find(j => j.id === jobId);
    if (!job) return;

    set({
      state: {
        ...state,
        systems: {
          ...state.systems,
          manufacturing: {
            ...mfg,
            blueprints: mfg.blueprints.map(b => b.id === job.blueprintId ? { ...b, isLocked: false } : b),
            researchJobs: mfg.researchJobs.filter(j => j.id !== jobId),
          },
        },
      },
    });
  },

  copyBlueprint: (blueprintId, runs) => {
    const { state } = get();
    if (!state.systems.factions.homeStationId || !state.systems.factions.homeStationSystemId) return false;
    const mfg = state.systems.manufacturing;

    const bp = mfg.blueprints.find(b => b.id === blueprintId);
    if (!bp || !bp || bp.type !== 'original' || bp.isLocked) return false;
    if (runs < 1 || runs > maxCopyRuns(state)) return false;

    if (!holds(state, 'blueprint-lab')) return false;

    // Check slot availability
    const usedSlots = mfg.researchJobs.length + mfg.copyJobs.length;
    const maxSlots  = getMaxResearchSlots(state);
    if (usedSlots >= maxSlots) return false;

    const totalTime = copyWork(state, runs);
    const jobId = `copy-${blueprintId}-${Date.now()}`;

    set({
      state: {
        ...state,
        systems: {
          ...state.systems,
          manufacturing: {
            ...mfg,
            blueprints: mfg.blueprints.map(b => b.id === blueprintId ? { ...b, isLocked: true } : b),
            copyJobs: [
              ...mfg.copyJobs,
              { id: jobId, blueprintId, runs, progress: 0, totalTime },
            ],
          },
        },
      },
    });
    return true;
  },

  cancelCopyJob: (jobId) => {
    const { state } = get();
    const mfg = state.systems.manufacturing;
    const job = mfg.copyJobs.find(j => j.id === jobId);
    if (!job) return;

    set({
      state: {
        ...state,
        systems: {
          ...state.systems,
          manufacturing: {
            ...mfg,
            blueprints: mfg.blueprints.map(b => b.id === job.blueprintId ? { ...b, isLocked: false } : b),
            copyJobs: mfg.copyJobs.filter(j => j.id !== jobId),
          },
        },
      },
    });
  },

  // ── Reprocessing ─────────────────────────────────────────────────────────

  queueReprocessing: (oreId, amount) => {
    const { state } = get();
    if (!state.unlocks['system-reprocessing']) return false;
    if (!state.systems.factions.homeStationId || !state.systems.factions.homeStationSystemId) return false;

    const have = state.resources[oreId] ?? 0;
    const batches = Math.floor(amount / BATCH_SIZE_BASE);
    if (batches < 1) return false;
    const totalOre = batches * BATCH_SIZE_BASE;
    if (have < totalOre) return false;

    const newResources = { ...state.resources, [oreId]: have - totalOre };
    const newJobs: ReprocessingJob[] = Array.from({ length: batches }, () => ({
      oreId, amount: BATCH_SIZE_BASE, progress: 0, isAuto: false,
    }));

    set({
      state: {
        ...state,
        resources: newResources,
        systems: {
          ...state.systems,
          reprocessing: {
            ...state.systems.reprocessing,
            queue: [...state.systems.reprocessing.queue, ...newJobs],
          },
        },
      },
    });
    return true;
  },

  cancelReprocessingJob: (index) => {
    const { state } = get();
    const job = state.systems.reprocessing.queue[index];
    if (!job) return;

    // Refund the ore (50% recovery on cancel; 100% if not yet started)
    const refund = job.progress === 0 ? job.amount : Math.floor(job.amount * 0.5);
    const newResources = { ...state.resources };
    newResources[job.oreId] = (newResources[job.oreId] ?? 0) + refund;

    set({
      state: {
        ...state,
        resources: newResources,
        systems: {
          ...state.systems,
          reprocessing: {
            ...state.systems.reprocessing,
            queue: state.systems.reprocessing.queue.filter((_, i) => i !== index),
          },
        },
      },
    });
  },

  toggleAutoReprocess: (oreId) => {
    const { state } = get();
    if (!state.systems.factions.homeStationId || !state.systems.factions.homeStationSystemId) return;
    const current = state.systems.reprocessing.autoTargets?.[oreId] ?? false;
    set({
      state: {
        ...state,
        systems: {
          ...state.systems,
          reprocessing: {
            ...state.systems.reprocessing,
            autoTargets: { ...(state.systems.reprocessing.autoTargets ?? {}), [oreId]: !current },
          },
        },
      },
    });
  },

  setAutoThreshold: (oreId, amount) => {
    const { state } = get();
    set({
      state: {
        ...state,
        systems: {
          ...state.systems,
          reprocessing: {
            ...state.systems.reprocessing,
            autoThreshold: { ...(state.systems.reprocessing.autoThreshold ?? {}), [oreId]: Math.max(0, amount) },
          },
        },
      },
    });
  },

  // ── Market ───────────────────────────────────────────────────────────────

  sellResource: (resourceId, amount, systemId) => {
    const { state } = get();
    if (!state.unlocks['system-market']) return false;
    const have = state.resources[resourceId] ?? 0;
    const sell = Math.min(Math.floor(amount), Math.floor(sellableUnits(state, resourceId)));
    if (sell <= 0) return false;
    if (systemId && systemId !== state.galaxy.currentSystemId && !tradingPostSystems(state).includes(systemId)) return false;

    const currentSystemId = systemId ?? state.galaxy.currentSystemId;
    const isk = calculateSellValue(state, resourceId, sell, currentSystemId);
    if (isk === 0) return false;

    const basePrice = state.systems.market.prices[resourceId] ?? 0;

    const newLifetime = {
      ...(state.systems.market.lifetimeSold ?? {}),
      [resourceId]: ((state.systems.market.lifetimeSold ?? {})[resourceId] ?? 0) + isk,
    };

    const updatedState = {
      ...noteIsk(state, saleSource(resourceId), isk, { resourceId, systemId: currentSystemId }),
      resources: {
        ...state.resources,
        [resourceId]: have - sell,
        'credits': (state.resources['credits'] ?? 0) + isk,
      },
      systems: {
        ...state.systems,
        market: { ...state.systems.market, lifetimeSold: newLifetime },
      },
      galaxy: basePrice > 0
        ? recordMarketTrade(state, resourceId, currentSystemId, sell)
        : state.galaxy,
    };

    set({ state: withCorpNews(contactFromTrade(countDesignSales(updatedState, resourceId, sell), currentSystemId, resourceId, Date.now())) });
    if (basePrice > 0) {
      const priceBefore = getLocalPrice(state, resourceId, currentSystemId);
      const priceAfter = getLocalPrice(updatedState, resourceId, currentSystemId);
      useUiStore.getState().recordSale({ resourceId, units: sell, isk, priceChange: priceBefore > 0 ? priceAfter / priceBefore - 1 : 0 });
    }
    return true;
  },

  buyResourceFromSystem: (resourceId, systemId, amount) => {
    const { state } = get();
    if (!state.unlocks['system-market']) return false;

    const buyAmount = Math.min(Math.floor(amount), Math.floor(availableStock(state, resourceId, systemId)));
    if (buyAmount <= 0) return false;

    const currentSystemId = state.galaxy.currentSystemId;
    if (systemId !== currentSystemId && !state.galaxy.visitedSystems?.[systemId]) return false;

    const galaxySystems = generateGalaxy(state.galaxy.seed);
    const targetSystem = systemById(galaxySystems, systemId);
    if (!targetSystem) return false;

    const systemIndex = Math.max(0, galaxySystems.findIndex(system => system.id === systemId));
    const station = getStationInSystem(targetSystem, state.galaxy.seed, systemIndex);
    if (!station || !station.services.includes('market')) return false;

    const quote = getPurchaseQuote(state, resourceId, systemId, buyAmount);
    if (!quote) return false;

    const credits = state.resources['credits'] ?? 0;
    if (credits < quote.totalCost) return false;

    const newLifetimeBought = {
      ...(state.systems.market.lifetimeBought ?? {}),
      [resourceId]: ((state.systems.market.lifetimeBought ?? {})[resourceId] ?? 0) + quote.totalCost,
    };

    const updatedState = {
      ...noteIsk(state, 'goods', -quote.totalCost, { systemId }),
      resources: {
        ...state.resources,
        credits: credits - quote.totalCost,
      },
      systems: {
        ...state.systems,
        market: {
          ...state.systems.market,
          lifetimeBought: newLifetimeBought,
        },
      },
      galaxy: recordMarketTrade(state, resourceId, systemId, -buyAmount),
    };

    const deposited = depositGoods(updatedState, systemId, { [resourceId]: { units: buyAmount, cost: quote.totalCost } });
    set({ state: withCorpNews(contactFromTrade(markBought(state, deposited, resourceId), systemId, resourceId, Date.now())) });
    return true;
  },

  sellStationGoods: (systemId, resourceId, units) => {
    const { state } = get();
    if (!state.unlocks['system-market']) return false;
    const before = getLocalPrice(state, resourceId, systemId);
    const sold = sellGoodsAt(state, systemId, resourceId, units);
    if (!sold) return false;
    set({ state: withCorpNews(contactFromTrade(sold.state, systemId, resourceId, Date.now())) });
    const after = getLocalPrice(sold.state, resourceId, systemId);
    useUiStore.getState().recordSale({ resourceId, units: Math.floor(units), isk: sold.isk, priceChange: before > 0 ? after / before - 1 : 0 });
    return true;
  },

  hireCourier: (fromSystemId, toSystemId, resourceIds) => {
    const next = hireCourier(get().state, fromSystemId, toSystemId, resourceIds);
    if (!next) return false;
    set({ state: next });
    return true;
  },

  sendFleetForGoods: (fleetId, fromSystemId, toSystemId, resourceIds) => {
    const next = sendFleetForGoods(get().state, fleetId, fromSystemId, toSystemId, resourceIds);
    if (!next) return false;
    set({ state: withJoinTarget(next, fleetId, null) });
    return true;
  },

  sellAll: (resourceId) => {
    const { state } = get();
    const have = state.resources[resourceId] ?? 0;
    if (have <= 0) return false;
    return get().sellResource(resourceId, have);
  },

  toggleAutoSell: (resourceId) => {
    const { state } = get();
    const current = state.systems.market.autoSell?.[resourceId];
    const newEntry = { enabled: !(current?.enabled ?? false), threshold: current?.threshold ?? 0 };
    set({
      state: {
        ...state,
        systems: {
          ...state.systems,
          market: {
            ...state.systems.market,
            autoSell: { ...(state.systems.market.autoSell ?? {}), [resourceId]: newEntry },
          },
        },
      },
    });
  },

  setAutoSellThreshold: (resourceId, amount) => {
    const { state } = get();
    const current = state.systems.market.autoSell?.[resourceId];
    set({
      state: {
        ...state,
        systems: {
          ...state.systems,
          market: {
            ...state.systems.market,
            autoSell: {
              ...(state.systems.market.autoSell ?? {}),
              [resourceId]: {
                enabled: current?.enabled ?? false,
                threshold: Math.max(0, amount),
              },
            },
          },
        },
      },
    });
  },

  // ── Pilot ────────────────────────────────────────────────────────────────

  renamePilot: (name) => {
    const { state } = get();
    const trimmed = name.trim().slice(0, 32);
    if (!trimmed) return;
    set({ state: { ...state, corp: { ...state.corp, name: trimmed } } });
  },

  renameCorpName: (name) => {
    const { state } = get();
    const trimmed = name.trim().slice(0, 40);
    if (!trimmed) return;
    set({ state: { ...state, corp: { ...state.corp, name: trimmed } } });
  },

  foundCorporation: (choice) => {
    set({ state: syncDesigns({ ...foundCorporation(choice), settings: get().state.settings }), offlineSummary: null });
    get().saveToStorage();
  },

  markHqSeen: () => set(({ state }) => ({ state: withHistory(state, { seenAt: state.lastUpdatedAt }) })),
  toggleCorpFocus: (focus) => applyTo(set, get, state => withFocusToggled(state, focus)),

  takeLoan: (amount, hours) => applyTo(set, get, state => takeLoan(state, amount, hours)),

  acceptContract: (offerId, fleetId) => applyTo(set, get, state => acceptContract(state, offerId, fleetId)),
  sendOnContract: (contractId, fleetId) => applyTo(set, get, state => sendOnContract(state, contractId, fleetId)),
  deliverContract: (contractId) => applyTo(set, get, state => deliverContract(state, contractId)),
  dropContract: (contractId) => applyTo(set, get, state => dropContract(state, contractId)),
  huntLeader: (fleetId, leaderId) => applyTo(set, get, state => {
    const next = huntLeaderInState(state, fleetId, leaderId);
    return next && withJoinTarget(next, fleetId, null);
  }),
  assaultStronghold: (fleetId, holdId) => applyTo(set, get, state => assaultStronghold(state, fleetId, holdId)),
  dropChain: (chainId) => applyTo(set, get, state => dropChain(state, chainId)),
  chartConstellation: (fleetId, chartKey) => applyTo(set, get, state => sendToChart(state, fleetId, chartKey)),
  settleChart: (chartKey, fate) => applyTo(set, get, state => settleChart(state, chartKey, fate)),
  startExpedition: (fleetId, doorId, depth, supplies) => applyTo(set, get, state => startExpedition(state, fleetId, doorId, depth, supplies)),
  turnBack: (expeditionId) => applyTo(set, get, state => callBack(state, expeditionId)),
  startSkillTree: (path, start) => applyTo(set, get, state => startTreeAt(state, path, start)),
  takeSkill: (path, node) => applyTo(set, get, state => takeSkill(state, path, node)),
  takeBackSkill: (path, node) => applyTo(set, get, state => takeBackSkill(state, path, node)),
  clearSkillTree: (path) => applyTo(set, get, state => clearTree(state, path)),
  addPartner: (corpId) => applyTo(set, get, state => addPartner(state, corpId)),
  dropPartner: (corpId) => applyTo(set, get, state => dropPartner(state, corpId)),
  deliverToPartner: (corpId) => applyTo(set, get, state => deliverToPartner(state, corpId)),
  createDesign: (name, hullId, traits) => applyTo(set, get, state => createDesign(state, name, hullId, traits)),
  removeDesign: (designId) => applyTo(set, get, state => removeDesign(state, designId)),
  setRouteLegs: (routeId, legs) => applyTo(set, get, state => withRouteLegs(state, routeId, legs)),
  startSupplyLine: (fleetId, recipeId) => applyTo(set, get, state => startSupplyLine(state, fleetId, recipeId)),
  claimPocket: (systemId) => applyTo(set, get, state => claimPocket(state, systemId)),
  openCharter: (regionIndex) => applyTo(set, get, state => openCharter(state, regionIndex)),
  buyCharterPoint: (regionIndex) => applyTo(set, get, state => buyPoint(state, regionIndex)),
  setCharterPlan: (regionIndex, plan) => applyTo(set, get, state => setPlan(state, regionIndex, plan)),
  nameCapital: (regionIndex) => applyTo(set, get, state => nameCapital(state, regionIndex)),

  repayLoan: (loanId) => applyTo(set, get, state => repayLoan(state, loanId)),

  setAudioEnabled: (enabled) => {
    const { state } = get();
    set({
      state: {
        ...state,
        settings: {
          ...state.settings,
          audioEnabled: enabled,
        },
      },
    });
  },

  setMasterVolume: (volume) => {
    const { state } = get();
    set({
      state: {
        ...state,
        settings: {
          ...state.settings,
          masterVolume: Math.max(0, Math.min(1, volume)),
        },
      },
    });
  },

  // ── Fleet ────────────────────────────────────────────────────────────────

  deployShip: (hullId, customName) => {
    const newState = deployShip(get().state, hullId, customName);
    if (!newState) return false;
    set({ state: newState });
    return true;
  },

  recallShip: (shipId) => {
    const newState = recallShip(get().state, shipId);
    if (!newState) return false;
    set({ state: newState });
    return true;
  },

  assignPilotToShip: (pilotId, shipId) => {
    const newState = assignPilotToShip(get().state, pilotId, shipId);
    if (!newState) return false;
    set({ state: newState });
    return true;
  },

  setShipActivity: (shipId, activity, assignedBeltId) => {
    const newState = setShipActivity(get().state, shipId, activity, assignedBeltId);
    if (!newState) return false;
    set({ state: newState });
    return true;
  },

  repairShip: (shipId) => {
    const newState = repairShipInState(get().state, shipId);
    if (!newState) return false;
    set({ state: newState });
    return true;
  },

  fitModule: (shipId, slotType, moduleId) => {
    const newState = fitModule(get().state, shipId, slotType, moduleId);
    if (!newState) return false;
    set({ state: newState });
    return true;
  },

  removeModule: (shipId, slotType, index) => {
    const newState = removeModule(get().state, shipId, slotType, index);
    if (!newState) return false;
    set({ state: newState });
    return true;
  },

  addPilotSkillToQueue: (pilotId, skillId, targetLevel) => {
    const { state } = get();
    const pilot = state.systems.fleet.pilots[pilotId];
    if (!pilot) return false;
    const newSkillState = enqueuePilotSkill(pilot, skillId, targetLevel);
    if (!newSkillState) return false;
    set({
      state: {
        ...state,
        systems: {
          ...state.systems,
          fleet: {
            ...state.systems.fleet,
            pilots: {
              ...state.systems.fleet.pilots,
              [pilotId]: { ...pilot, skills: newSkillState },
            },
          },
        },
      },
    });
    return true;
  },

  removePilotSkillFromQueue: (pilotId, index) => {
    const { state } = get();
    const pilot = state.systems.fleet.pilots[pilotId];
    if (!pilot) return;
    const newSkillState = dequeuePilotSkill(pilot, index);
    set({
      state: {
        ...state,
        systems: {
          ...state.systems,
          fleet: {
            ...state.systems.fleet,
            pilots: { ...state.systems.fleet.pilots, [pilotId]: { ...pilot, skills: newSkillState } },
          },
        },
      },
    });
  },

  setPilotTrainingFocus: (pilotId, focus) => {
    const { state } = get();
    const pilot = state.systems.fleet.pilots[pilotId];
    if (!pilot) return;
    set({
      state: {
        ...state,
        systems: {
          ...state.systems,
          fleet: {
            ...state.systems.fleet,
            pilots: {
              ...state.systems.fleet.pilots,
              [pilotId]: { ...pilot, skills: { ...pilot.skills, idleTrainingFocus: focus } },
            },
          },
        },
      },
    });
  },

  hirePilot: (offerId) => {
    const { state } = get();
    const offer = state.systems.fleet.recruitmentOffers.find(o => o.id === offerId);
    if (!offer) return false;
    const credits = state.resources['credits'] ?? 0;
    if (credits < offer.hiringCost) return false;

    const newPilot = generatePilot(state.galaxy.seed, offer.pilotSeed);
    const newOffers = state.systems.fleet.recruitmentOffers.filter(o => o.id !== offerId);

    set({
      state: {
        ...noteEvents(noteIsk(state, 'hiring', -offer.hiringCost), [{ at: state.lastUpdatedAt, kind: 'crew', tone: 'plain', title: `Hired ${newPilot.name}` }]),
        resources: { ...state.resources, 'credits': credits - offer.hiringCost },
        systems: {
          ...state.systems,
          fleet: {
            ...state.systems.fleet,
            pilots: { ...state.systems.fleet.pilots, [newPilot.id]: newPilot },
            recruitmentOffers: newOffers,
          },
        },
      },
    });
    return true;
  },

  refreshRecruitmentOffers: () => {
    const { state } = get();
    const epoch = state.systems.fleet.recruitmentOffers.length; // simple epoch
    const newOffers = generateRecruitmentOffers(state.galaxy.seed, epoch);
    set({
      state: {
        ...state,
        systems: {
          ...state.systems,
          fleet: { ...state.systems.fleet, recruitmentOffers: newOffers },
        },
      },
    });
  },

  renamePilotCharacter: (pilotId, name) => {
    const { state } = get();
    const pilot = state.systems.fleet.pilots[pilotId];
    if (!pilot) return;
    const trimmed = name.trim().slice(0, 32);
    if (!trimmed) return;
    set({
      state: {
        ...state,
        systems: {
          ...state.systems,
          fleet: {
            ...state.systems.fleet,
            pilots: { ...state.systems.fleet.pilots, [pilotId]: { ...pilot, name: trimmed } },
          },
        },
      },
    });
  },

  issueFleetOrder: (shipId, destinationId, securityFilter = 'shortest', pauseOnArrival = false) => {
    const newState = issueFleetOrder(get().state, shipId, destinationId, securityFilter, pauseOnArrival);
    if (!newState) return false;
    set({ state: newState });
    return true;
  },

  cancelFleetOrder: (shipId) => {
    const newState = cancelFleetOrder(get().state, shipId);
    if (!newState) return false;
    set({ state: newState });
    return true;
  },

  createPlayerFleet: (name, shipIds, firstWing) => {
    const newState = createPlayerFleet(get().state, name, shipIds, firstWing);
    if (!newState) return null;
    // Extract the newly created fleet ID (the one not present before)
    const before = new Set(Object.keys(get().state.systems.fleet.fleets));
    set({ state: newState });
    const after = Object.keys(newState.systems.fleet.fleets);
    return after.find(id => !before.has(id)) ?? null;
  },

  disbandPlayerFleet: (fleetId) => {
    const { state } = get();
    const fleet = state.systems.fleet.fleets[fleetId];
    if (!fleet || hasDispatchedHaulingWing(fleet)) return false;
    const newState = disbandPlayerFleet(state, fleetId);
    if (!newState) return false;
    set({ state: newState });
    return true;
  },

  addShipToFleet: (fleetId, shipId) => {
    const { state } = get();
    const fleet = state.systems.fleet.fleets[fleetId];
    if (!fleet || hasDispatchedHaulingWing(fleet)) return false;
    const newState = addShipToFleet(state, fleetId, shipId);
    if (!newState) return false;
    set({ state: newState });
    return true;
  },

  removeShipFromFleet: (fleetId, shipId) => {
    const { state } = get();
    const fleet = state.systems.fleet.fleets[fleetId];
    if (!fleet || hasDispatchedHaulingWing(fleet)) return false;
    const newState = removeShipFromFleet(state, fleetId, shipId);
    if (!newState) return false;
    set({ state: newState });
    return true;
  },

  renamePlayerFleet: (fleetId, name) => {
    const newState = renamePlayerFleet(get().state, fleetId, name);
    if (!newState) return false;
    set({ state: newState });
    return true;
  },

  movePlayerFleet: (fleetId, direction) => {
    const state = get().state;
    const ids = Object.keys(state.systems.fleet.fleets);
    const idx = ids.indexOf(fleetId);
    if (idx === -1) return;
    const newIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (newIdx < 0 || newIdx >= ids.length) return;
    [ids[idx], ids[newIdx]] = [ids[newIdx], ids[idx]];
    const reordered: Record<string, import('@/types/game.types').PlayerFleet> = {};
    for (const id of ids) reordered[id] = state.systems.fleet.fleets[id];
    set({ state: { ...state, systems: { ...state.systems, fleet: { ...state.systems.fleet, fleets: reordered } } } });
  },

  issueFleetGroupOrder: (fleetId, destinationId, securityFilter = 'shortest', pauseOnArrival = false) => {
    const { state } = get();
    const fleet = state.systems.fleet.fleets[fleetId];
    if (!fleet || hasDispatchedHaulingWing(fleet)) return false;
    const newState = issueFleetGroupOrder(state, fleetId, destinationId, securityFilter, pauseOnArrival);
    if (!newState) return false;
    set({ state: withJoinTarget(withRoamAnchor(newState, fleetId, destinationId), fleetId, null) });
    return true;
  },

  haulFleetToHQ: (fleetId) => {
    const { state } = get();
    const homeSystemId = state.systems.factions.homeStationSystemId;
    if (!homeSystemId) return false;

    const fleet = state.systems.fleet.fleets[fleetId];
    if (!fleet || hasDispatchedHaulingWing(fleet)) return false;
    if (fleet.fleetOrder) return false;
    if (getHaulingWings(fleet).length > 0) return false;
    if (fleet.currentSystemId === homeSystemId) return false;
    if (getFleetStoredCargo(fleet) <= 0) return false;

    const stagedState: GameState = {
      ...state,
      systems: {
        ...state.systems,
        fleet: {
          ...state.systems.fleet,
          fleets: {
            ...state.systems.fleet.fleets,
            [fleetId]: {
              ...fleet,
              miningOriginSystemId: fleet.currentSystemId,
              hqOffloadStartedAt: null,
            },
          },
        },
      },
    };

    const newState = issueFleetGroupOrder(stagedState, fleetId, homeSystemId);
    if (!newState) return false;
    set({ state: newState });
    return true;
  },

  dispatchHaulingWingToHQ: (fleetId, wingId) => {
    const { state } = get();
    const homeSystemId = state.systems.factions.homeStationSystemId;
    if (!homeSystemId) return false;
    const fleet = state.systems.fleet.fleets[fleetId];
    if (!fleet) return false;
    if (fleet.fleetOrder) return false;
    const targetWingId = wingId
      ?? (fleet.wings ?? []).find(wing => wing.type === 'hauling' && !wing.isDispatched)?.id;
    if (!targetWingId) return false;
    const newState = dispatchHaulerWing(state, fleetId, targetWingId, homeSystemId);
    if (!newState) return false;
    set({ state: newState });
    return true;
  },

  cancelFleetGroupOrder: (fleetId) => {
    const { state } = get();
    const fleet = state.systems.fleet.fleets[fleetId];
    if (!fleet || hasDispatchedHaulingWing(fleet)) return false;
    const newState = cancelFleetGroupOrder(state, fleetId);
    if (!newState) return false;
    set({ state: fleet.chartingKey ? withJoinTarget(newState, fleetId, null) : newState });
    return true;
  },

  setShipRole: (shipId, role) => {
    const newState = setShipRoleInState(get().state, shipId, role);
    if (!newState) return false;
    set({ state: newState });
    return true;
  },

  setFleetDoctrine: (fleetId, doctrine) => {
    const newState = setFleetDoctrineInState(get().state, fleetId, doctrine);
    if (!newState) return false;
    set({ state: newState });
    return true;
  },

  issuePatrolOrder: (fleetId, systemId) => {
    const fleet = get().state.systems.fleet.fleets[fleetId];
    if (!fleet || !issuePatrolOrderInState(get().state, fleetId, systemId)) return false;
    if (systemId && systemId !== fleet.currentSystemId && !get().issueFleetGroupOrder(fleetId, systemId, 'shortest')) return false;
    const newState = issuePatrolOrderInState(get().state, fleetId, systemId);
    if (!newState) return false;
    set({ state: withJoinTarget(newState, fleetId, null) });
    return true;
  },

  sendFleetToJoin: (fleetId, targetFleetId) => {
    const { state } = get();
    const fleet = state.systems.fleet.fleets[fleetId];
    const target = state.systems.fleet.fleets[targetFleetId];
    if (!fleet || !target || fleet.id === target.id || fleet.fleetOrder || fleet.combatOrder || hasDispatchedHaulingWing(fleet)) return false;
    const meetAt = (state.systems.fleet.tradeRoutes ?? []).find(route => route.fleetId === targetFleetId && route.enabled)?.fromSystemId
      ?? target.miningOriginSystemId
      ?? target.currentSystemId;
    const moved = fleet.currentSystemId === meetAt ? state : issueFleetGroupOrder(state, fleetId, meetAt, 'shortest');
    if (!moved) return false;
    set({ state: withJoinTarget(moved, fleetId, targetFleetId) });
    return true;
  },

  issueCombatRaidOrder: (fleetId, npcGroupId) => {
    const newState = issueCombatRaidOrderInState(get().state, fleetId, npcGroupId);
    if (!newState) return false;
    set({ state: newState });
    return true;
  },

  cancelCombatOrder: (fleetId) => {
    const newState = cancelCombatOrderInState(get().state, fleetId);
    if (!newState) return false;
    set({ state: newState });
    return true;
  },

  // ── Trade routes ─────────────────────────────────────────────────────────

  createTradeRoute: (params) => {
    const state = get().state;
    if (!holds(state, 'trade-routes')) return false;

    const existing  = state.systems.fleet.tradeRoutes ?? [];
    if (routeSlotsLeft(state) < 1) return false;
    if (closedToTrade(state, params.fromSystemId) || closedToTrade(state, params.toSystemId)) return false;

    // Verify the fleet exists
    if (!state.systems.fleet.fleets[params.fleetId] || state.systems.fleet.fleets[params.fleetId].awayUntil) return false;

    const newRoute: TradeRoute = {
      id:               `route-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name:             params.name || `Route ${existing.length + 1}`,
      fleetId:          params.fleetId,
      fromSystemId:     params.fromSystemId,
      toSystemId:       params.toSystemId,
      resourceId:       params.resourceId,
      amountPerRun:     Math.max(1, params.amountPerRun),
      enabled:          true,
      inTransit:        0,
      buyCostForTransit: 0,
      lastRunProfit:    null,
      totalRunsCompleted: 0,
      mode:             params.mode ?? 'trade',
      ...(params.pickFromPost ? { pickFromPost: true } : {}),
      ...(params.dropAtPost ? { dropAtPost: true } : {}),
    };

    set(s => ({
      state: {
        ...s.state,
        systems: {
          ...s.state.systems,
          fleet: { ...s.state.systems.fleet, tradeRoutes: [...existing, newRoute] },
        },
      },
    }));
    return true;
  },

  deleteTradeRoute: (routeId) => {
    set(s => ({
      state: {
        ...s.state,
        systems: {
          ...s.state.systems,
          fleet: {
            ...s.state.systems.fleet,
            tradeRoutes: (s.state.systems.fleet.tradeRoutes ?? []).filter(r => r.id !== routeId),
          },
        },
      },
    }));
  },

  changeTradeRoute: (routeId, change) => {
    const { state } = get();
    const routes = state.systems.fleet.tradeRoutes ?? [];
    if (!routes.some(route => route.id === routeId && !route.contractId && !route.recipeId)) return false;
    const nextRun = { ...change, amountPerRun: Math.max(1, Math.floor(change.amountPerRun)) };
    set({ state: { ...state, systems: { ...state.systems, fleet: { ...state.systems.fleet, tradeRoutes: routes.map(route => route.id === routeId ? { ...route, nextRun } : route) } } } });
    return true;
  },

  toggleTradeRoute: (routeId) => {
    set(s => ({
      state: {
        ...s.state,
        systems: {
          ...s.state.systems,
          fleet: {
            ...s.state.systems.fleet,
            tradeRoutes: (s.state.systems.fleet.tradeRoutes ?? []).map(r =>
              r.id === routeId ? { ...r, enabled: !r.enabled, pausedForLoss: false, healthySince: null } : r,
            ),
          },
        },
      },
    }));
  },

  setTradeRouteHop: (routeId, end, on) => {
    set(s => ({
      state: {
        ...s.state,
        systems: {
          ...s.state.systems,
          fleet: {
            ...s.state.systems.fleet,
            tradeRoutes: (s.state.systems.fleet.tradeRoutes ?? []).map(r =>
              r.id === routeId ? { ...r, [end]: on, health: undefined } : r,
            ),
          },
        },
      },
    }));
  },

  setTradeRouteAutoPause: (routeId, autoPause) => {
    set(s => ({
      state: {
        ...s.state,
        systems: {
          ...s.state.systems,
          fleet: {
            ...s.state.systems.fleet,
            tradeRoutes: (s.state.systems.fleet.tradeRoutes ?? []).map(r =>
              r.id === routeId ? { ...r, autoPause } : r,
            ),
          },
        },
      },
    }));
  },

  // ── Factions ──────────────────────────────────────────────

  adjustReputation: (factionId, delta) => {
    const { state } = get();
    set({
      state: {
        ...state,
        systems: {
          ...state.systems,
          factions: adjustRep(state.systems.factions, factionId, delta),
        },
      },
    });
  },

  dockAtStation: (stationId) => {
    const { state } = get();
    // Find the system that contains this station
    const galaxy = generateGalaxy(state.galaxy.seed);
    const system = galaxy.find(s => s.stationId === stationId);
    if (!system || !system.factionId) return false;
    const sysIndex = system.id === 'home' ? 0 : parseInt(system.id.replace('sys-', ''), 10);
    const station = getStationInSystem(system, state.galaxy.seed, isNaN(sysIndex) ? 0 : sysIndex);
    if (!station) return false;
    const newFactions = dockAtStation(state.systems.factions, station);
    if (!newFactions) return false;
    set({
      state: {
        ...state,
        systems: { ...state.systems, factions: newFactions },
      },
    });
    return true;
  },

  undockFromStation: () => {
    const { state } = get();
    set({
      state: {
        ...state,
        systems: {
          ...state.systems,
          factions: undockFromStation(state.systems.factions),
        },
      },
    });
  },

  registerWithStation: (stationId) => {
    const { state } = get();
    const galaxy = generateGalaxy(state.galaxy.seed);
    const system = galaxy.find(entry => entry.stationId === stationId);
    if (!system || !system.factionId) return false;

    const sysIndex = system.id === 'home' ? 0 : parseInt(system.id.replace('sys-', ''), 10);
    const station = getStationInSystem(system, state.galaxy.seed, isNaN(sysIndex) ? 0 : sysIndex);
    if (!station) return false;

    const factions = state.systems.factions;
    if (factions.dockedStationId !== station.id) return false;

    const rep = factions.rep[station.factionId] ?? 0;
    if (rep < station.registrationRepRequired) return false;

    const credits = state.resources['credits'] ?? 0;
    const registeredStations = factions.registeredStations ?? [];
    const alreadyRegistered = registeredStations.includes(station.id);
    if (!alreadyRegistered && credits < station.registrationCost) return false;

    set({
      state: {
        ...noteIsk(state, 'fees', alreadyRegistered ? 0 : -station.registrationCost, { systemId: system.id }),
        resources: alreadyRegistered
          ? state.resources
          : { ...state.resources, credits: credits - station.registrationCost },
        systems: {
          ...state.systems,
          factions: {
            ...factions,
            registeredStations: alreadyRegistered ? registeredStations : [...registeredStations, station.id],
            homeStationId: station.id,
            homeStationSystemId: system.id,
          },
        },
      },
    });
    return true;
  },

  setHomeStation: (stationId, systemId) => {
    const { state } = get();
    const factions = state.systems.factions;
    const existing = factions.registeredStations ?? [];
    const outpost = factions.outposts[systemId];
    const isKnownOutpost = outpost?.id === stationId;
    if (!existing.includes(stationId) && !isKnownOutpost) return;
    set({
      state: {
        ...state,
        systems: {
          ...state.systems,
          factions: {
            ...factions,
            homeStationId: stationId,
            homeStationSystemId: systemId,
            registeredStations: existing,
          },
        },
      },
    });
  },

  advancePost: (systemId) => {
    const { state } = get();
    const next = advancePost(state, systemId);
    if (!next) return false;
    set({ state: next });
    return true;
  },

  deployPOS: (systemId) => {
    const { state } = get();
    const factions = state.systems.factions;
    const existingOutpost = factions.outposts[systemId];
    if (existingOutpost) return false;

    const posCores = state.resources['pos-core'] ?? 0;
    if (posCores < 1) return false;

    const fleetsInSystem = Object.values(state.systems.fleet.fleets).filter(fleet => fleet.currentSystemId === systemId && fleet.shipIds.length > 0);
    if (fleetsInSystem.length === 0) return false;

    const system = getSystemById(state.galaxy.seed, systemId);
    const outpostId = getOutpostId(systemId);
    const outpost = {
      id: outpostId,
      systemId,
      name: getOutpostDisplayName(system.name),
      builtAt: Date.now(),
      level: 3,
      storageBonus: 0.5,
      tier: 3 as const,
      damagedAt: null,
    };

    set({
      state: {
        ...state,
        resources: { ...state.resources, 'pos-core': posCores - 1 },
        systems: {
          ...state.systems,
          structures: {
            ...state.systems.structures,
            levels: { ...state.systems.structures.levels, [outpostId]: 1 },
          },
          factions: {
            ...factions,
            outposts: { ...factions.outposts, [systemId]: outpost },
            homeStationId: outpostId,
            homeStationSystemId: systemId,
          },
        },
      },
    });
    return true;
  },

  // ── Galaxy / Travel ─────────────────────────────────────────────────────

  initiateWarp: (toSystemId) => {
    const { state } = get();
    const galaxy = state.galaxy;
    if (galaxy.warp) return false;                        // already in warp
    if (galaxy.currentSystemId === toSystemId) return false; // already here

    const seed = galaxy.seed;
    const fromSystem = getSystemById(seed, galaxy.currentSystemId);
    const toSystem   = getSystemById(seed, toSystemId);
    const duration   = calcWarpDuration(state, fromSystem, toSystem);

    set({
      state: {
        ...state,
        // Pause all mining belts while in warp
        systems: {
          ...state.systems,
          mining: {
            ...state.systems.mining,
            targets: Object.fromEntries(
              Object.keys(state.systems.mining.targets).map(k => [k, false]),
            ),
          },
        },
        galaxy: {
          ...galaxy,
          warp: {
            fromSystemId: galaxy.currentSystemId,
            toSystemId,
            startedAt: Date.now(),
            durationSeconds: duration,
            progress: 0,
          },
        },
      },
    });
    return true;
  },

  cancelWarp: () => {
    const { state } = get();
    const warp = state.galaxy.warp;
    if (!warp) return;
    // Can only cancel before 50% through
    const progress = Math.min(1, (Date.now() - warp.startedAt) / 1000 / warp.durationSeconds);
    if (progress >= 0.5) return;
    set({ state: { ...state, galaxy: { ...state.galaxy, warp: null } } });
  },

  scanSystem: (systemId) => {
    const { state } = get();
    set({
      state: {
        ...state,
        galaxy: {
          ...state.galaxy,
          scannedSystems: { ...state.galaxy.scannedSystems, [systemId]: true },
        },
      },
    });
  },

  getGalaxy: () => {
    return generateGalaxy(get().state.galaxy.seed);
  },

  // ── Fleet Commander ───────────────────────────────────────────────────────

  designateFleetCommander: (fleetId, pilotId) => {
    const { state } = get();
    const fleet = state.systems.fleet.fleets[fleetId];
    if (!fleet) return false;

    if (pilotId !== null) {
      const pilot = state.systems.fleet.pilots[pilotId];
      if (!pilot) return false;
      const pilotShipId = pilot.assignedShipId;
      const inFleet = pilotShipId && fleet.shipIds.includes(pilotShipId);
      if (!inFleet) return false;
    }

    set({
      state: {
        ...state,
        systems: {
          ...state.systems,
          fleet: {
            ...state.systems.fleet,
            fleets: {
              ...state.systems.fleet.fleets,
              [fleetId]: { ...fleet, commanderId: pilotId },
            },
          },
        },
      },
    });
    return true;
  },

  queueCommanderSkill: (pilotId, skillId, targetLevel) => {
    const { state } = get();
    const pilot = state.systems.fleet.pilots[pilotId];
    if (!pilot) return false;

    if (!COMMANDER_SKILL_DEFINITIONS[skillId]) return false;

    const currentLevel = pilot.commandSkills?.levels[skillId] ?? 0;
    if (targetLevel <= currentLevel) return false;

    const existing = pilot.commandSkills?.queue ?? [];
    if (existing.some(e => e.skillId === skillId && e.targetLevel === targetLevel)) return false;

    const newQueue = [...existing, { skillId, targetLevel }];
    const cs = pilot.commandSkills ?? { levels: {}, queue: [], activeSkillId: null, activeProgress: 0 };

    set({
      state: {
        ...state,
        systems: {
          ...state.systems,
          fleet: {
            ...state.systems.fleet,
            pilots: {
              ...state.systems.fleet.pilots,
              [pilotId]: {
                ...pilot,
                commandSkills: {
                  ...cs,
                  queue: newQueue,
                  activeSkillId: cs.activeSkillId ?? skillId,
                  activeProgress: cs.activeSkillId ? cs.activeProgress : 0,
                },
              },
            },
          },
        },
      },
    });
    return true;
  },

  removeCommanderSkillFromQueue: (pilotId, index) => {
    const { state } = get();
    const pilot = state.systems.fleet.pilots[pilotId];
    if (!pilot) return;
    const cs = pilot.commandSkills ?? { levels: {}, queue: [], activeSkillId: null, activeProgress: 0 };
    const newQueue = cs.queue.filter((_, i) => i !== index);
    set({
      state: {
        ...state,
        systems: {
          ...state.systems,
          fleet: {
            ...state.systems.fleet,
            pilots: {
              ...state.systems.fleet.pilots,
              [pilotId]: { ...pilot, commandSkills: { ...cs, queue: newQueue } },
            },
          },
        },
      },
    });
  },

  createFleetWing: (fleetId, type, name) => {
    const { state } = get();
    const fleet = state.systems.fleet.fleets[fleetId];
    if (!fleet) return false;
    if (fleet.fleetOrder) return false;

    const wingId = `wing-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const newWing = {
      id: wingId,
      name: name.trim() || `${type[0].toUpperCase()}${type.slice(1)} Wing`,
      type,
      shipIds: [],
      commanderId: null,
      cargoHold: {},
      escortWingId: null,
      isDispatched: false,
      haulingOriginSystemId: null,
      hqOffloadStartedAt: null,
      recentTransitArrival: null,
      lastEscortCombatAt: 0,
    };

    set({
      state: {
        ...state,
        systems: {
          ...state.systems,
          fleet: {
            ...state.systems.fleet,
            fleets: {
              ...state.systems.fleet.fleets,
              [fleetId]: { ...fleet, wings: [...(fleet.wings ?? []), newWing] },
            },
          },
        },
      },
    });
    return true;
  },

  renameFleetWing: (fleetId, wingId, name) => {
    const { state } = get();
    const fleet = state.systems.fleet.fleets[fleetId];
    if (!fleet) return false;
    if (fleet.fleetOrder) return false;

    const trimmed = name.trim();
    if (!trimmed) return false;

    const nextWings = (fleet.wings ?? []).map(wing =>
      wing.id === wingId ? { ...wing, name: trimmed } : wing,
    );
    if (nextWings.every(wing => wing.id !== wingId)) return false;

    set({
      state: {
        ...state,
        systems: {
          ...state.systems,
          fleet: {
            ...state.systems.fleet,
            fleets: {
              ...state.systems.fleet.fleets,
              [fleetId]: { ...fleet, wings: nextWings },
            },
          },
        },
      },
    });
    return true;
  },

  deleteFleetWing: (fleetId, wingId) => {
    const { state } = get();
    const fleet = state.systems.fleet.fleets[fleetId];
    if (!fleet) return false;
    if (fleet.fleetOrder) return false;

    const targetWing = (fleet.wings ?? []).find(wing => wing.id === wingId);
    if (!targetWing) return false;
    if (targetWing.isDispatched) return false;

    const nextWings = (fleet.wings ?? [])
      .filter(wing => wing.id !== wingId)
      .map(wing => wing.escortWingId === wingId ? { ...wing, escortWingId: null } : wing);
    const nextCargoHold = { ...fleet.cargoHold };
    for (const [resourceId, amount] of Object.entries(targetWing.cargoHold ?? {})) {
      if (amount > 0) nextCargoHold[resourceId] = (nextCargoHold[resourceId] ?? 0) + amount;
    }

    set({
      state: {
        ...state,
        systems: {
          ...state.systems,
          fleet: {
            ...state.systems.fleet,
            fleets: {
              ...state.systems.fleet.fleets,
              [fleetId]: { ...fleet, cargoHold: nextCargoHold, wings: nextWings },
            },
          },
        },
      },
    });
    return true;
  },

  designateWingCommander: (fleetId, wingId, pilotId) => {
    const { state } = get();
    const fleet = state.systems.fleet.fleets[fleetId];
    if (!fleet) return false;
    if (fleet.fleetOrder) return false;

    const targetWing = (fleet.wings ?? []).find(wing => wing.id === wingId);
    if (!targetWing || targetWing.isDispatched) return false;

    if (pilotId !== null) {
      const pilot = state.systems.fleet.pilots[pilotId];
      if (!pilot?.assignedShipId) return false;
      if (!targetWing.shipIds.includes(pilot.assignedShipId)) return false;
    }

    const nextWings = (fleet.wings ?? []).map(wing => {
      if (pilotId !== null && wing.commanderId === pilotId) {
        return wing.id === wingId ? { ...wing, commanderId: pilotId } : { ...wing, commanderId: null };
      }
      return wing.id === wingId ? { ...wing, commanderId: pilotId } : wing;
    });

    set({
      state: {
        ...state,
        systems: {
          ...state.systems,
          fleet: {
            ...state.systems.fleet,
            fleets: {
              ...state.systems.fleet.fleets,
              [fleetId]: { ...fleet, wings: nextWings },
            },
          },
        },
      },
    });
    return true;
  },

  assignShipToWing: (fleetId, shipId, wingId) => {
    const { state } = get();
    const fleet = state.systems.fleet.fleets[fleetId];
    if (!fleet) return false;
    if (fleet.fleetOrder) return false;
    if (!fleet.shipIds.includes(shipId)) return false;
    const wings = fleet.wings ?? [];
    const sourceWing = wings.find(wing => wing.shipIds.includes(shipId));
    const targetWing = wingId !== null ? wings.find(wing => wing.id === wingId) : null;
    if (wingId !== null && !targetWing) return false;
    if (sourceWing?.isDispatched || targetWing?.isDispatched) return false;

    const ship = state.systems.fleet.ships[shipId];
    if (ship?.fleetOrder) return false;

    const nextWings = wings.map(wing => {
      const withoutShip = wing.shipIds.filter(id => id !== shipId);
      const nextShipIds = wing.id === wingId ? [...withoutShip, shipId] : withoutShip;
      const commanderShipId = wing.commanderId ? state.systems.fleet.pilots[wing.commanderId]?.assignedShipId : null;
      return {
        ...wing,
        shipIds: nextShipIds,
        commanderId: commanderShipId && nextShipIds.includes(commanderShipId) ? wing.commanderId : null,
      };
    });

    set({
      state: {
        ...state,
        systems: {
          ...state.systems,
          fleet: {
            ...state.systems.fleet,
            fleets: {
              ...state.systems.fleet.fleets,
              [fleetId]: { ...fleet, wings: nextWings },
            },
          },
        },
      },
    });
    return true;
  },

  assignWingToMiningBelt: (fleetId, wingId, beltId) => {
    const newState = assignWingToMiningBelt(get().state, fleetId, wingId, beltId);
    if (!newState) return false;
    set({ state: newState });
    return true;
  },

  setWingEscort: (fleetId, wingId, escortWingId) => {
    const { state } = get();
    const fleet = state.systems.fleet.fleets[fleetId];
    if (!fleet) return false;
    if (fleet.fleetOrder) return false;

    const wings = fleet.wings ?? [];
    const targetWing = wings.find(wing => wing.id === wingId);
    if (!targetWing) return false;
    if (targetWing.isDispatched) return false;
    if (escortWingId === wingId) return false;
    if (escortWingId !== null) {
      const escortWing = wings.find(wing => wing.id === escortWingId);
      if (!escortWing || escortWing.type !== 'combat' || escortWing.isDispatched) return false;
      if (wings.some(wing => wing.id !== wingId && wing.escortWingId === escortWingId)) return false;
    }

    const nextWings = wings.map(wing =>
      wing.id === wingId ? { ...wing, escortWingId } : wing,
    );

    set({
      state: {
        ...state,
        systems: {
          ...state.systems,
          fleet: {
            ...state.systems.fleet,
            fleets: {
              ...state.systems.fleet.fleets,
              [fleetId]: { ...fleet, wings: nextWings },
            },
          },
        },
      },
    });
    return true;
  },

  // ── Exploration ───────────────────────────────────────────────────────────

  setFleetScanning: (fleetId, scanning) => {
    const { state } = get();
    const fleet = state.systems.fleet.fleets[fleetId];
    if (!fleet || fleet.awayUntil) return false;
    set({
      state: {
        ...state,
        systems: {
          ...state.systems,
          fleet: {
            ...state.systems.fleet,
            fleets: {
              ...state.systems.fleet.fleets,
              [fleetId]: { ...fleet, chartingKey: undefined, surveyVisit: undefined, isScanning: scanning, surveyAnchorId: scanning ? fleet.fleetOrder?.destinationSystemId ?? fleet.currentSystemId : undefined },
            },
          },
        },
      },
    });
    return true;
  },

  lootSite: (fleetId, anomalyId) => {
    const { state } = get();
    const anomaly = (state.galaxy.anomalies[state.systems.fleet.fleets[fleetId]?.currentSystemId ?? ''] ?? []).find(candidate => candidate.id === anomalyId);
    if (!anomaly || (anomaly.type !== 'data-site' && anomaly.type !== 'relic-site' && anomaly.type !== 'combat-site')) return false;
    const next = workSite(state, fleetId, anomalyId, Date.now());
    if (!next) return false;
    set({ state: anomaly.type === 'data-site' ? withCorpNews(contactFromDataSite(next, anomaly.systemId, Date.now())) : next });
    return true;
  },

  activateOrePocket: (fleetId, anomalyId) => {
    const { state } = get();
    const anomaly = (state.galaxy.anomalies[state.systems.fleet.fleets[fleetId]?.currentSystemId ?? ''] ?? []).find(candidate => candidate.id === anomalyId);
    if (anomaly?.type !== 'ore-pocket') return false;
    const next = workSite(state, fleetId, anomalyId, Date.now());
    if (!next) return false;
    set({ state: next });
    return true;
  },

  jumpWormhole: (fleetId, anomalyId) => {
    const next = jumpWormhole(get().state, fleetId, anomalyId, Date.now());
    if (!next) return false;
    set({ state: next });
    return true;
  },

  sendFleetToMine: (fleetId, wingId, beltId, systemId) => {
    const next = sendFleetToMine(get().state, fleetId, wingId, beltId, systemId);
    if (!next) return false;
    set({ state: withJoinTarget(next, fleetId, null) });
    return true;
  },

  exploreSystem: (fleetId, systemId) => {
    const { state } = get();
    const fleet = state.systems.fleet.fleets[fleetId];
    if (!fleet || fleet.awayUntil || fleet.combatOrder || fleet.joinFleetId || hasDispatchedHaulingWing(fleet) || getOperationalFleetShipIds(fleet).length === 0) return false;
    let next: GameState = state;
    if (fleet.currentSystemId !== systemId) {
      const moved = issueFleetGroupOrder(state, fleetId, systemId, 'shortest');
      if (!moved) return false;
      next = moved;
    }
    const target = next.systems.fleet.fleets[fleetId];
    set({ state: { ...next, systems: { ...next.systems, fleet: { ...next.systems.fleet, fleets: { ...next.systems.fleet.fleets, [fleetId]: { ...target, surveyVisit: undefined, isScanning: true, surveyAnchorId: systemId, chartingKey: undefined } } } } } });
    return true;
  },

  // ── Persistence ──────────────────────────────────────────────────────────

  saveToStorage: () => {
    saveGame(get().state);
  },

  loadFromStorage: () => {
    const save = loadGame();
    if (!save) return;

    if (save.version < OLDEST_LOADABLE_SAVE_VERSION) {
      backUpSave(save.version);
      console.info('[Idleverse] Old save format detected (v%d). It was backed up and a fresh game started.', save.version);
      return;
    }

    // Patch any systems added after the save was created
    const defaults      = createInitialState();
    const patchedSystems = { ...defaults.systems, ...save.state.systems };
    const patchedUnlocks = { ...defaults.unlocks,  ...save.state.unlocks };
    const patchedSettings = { ...defaults.settings, ...save.state.settings };
    const patchedResources = { ...defaults.resources, ...save.state.resources };
    const patchedNotifications = {
      ...defaults.notifications,
      ...save.state.notifications,
      entries: Array.isArray(save.state.notifications?.entries) ? save.state.notifications.entries as NotificationEntry[] : [],
    };

    // Patch fleet — ensure pilots + recruitmentOffers exist (added after initial release)
    if (!patchedSystems.fleet.pilots) {
      patchedSystems.fleet = { ...patchedSystems.fleet, pilots: defaults.systems.fleet.pilots };
    }
    if (!patchedSystems.fleet.recruitmentOffers) {
      patchedSystems.fleet = { ...patchedSystems.fleet, recruitmentOffers: [] };
    }
    if (!patchedSystems.fleet.recruitmentMilestones) {
      patchedSystems.fleet = { ...patchedSystems.fleet, recruitmentMilestones: {} };
    }
    patchedSystems.fleet = {
      ...patchedSystems.fleet,
      recruitmentOffers: (patchedSystems.fleet.recruitmentOffers ?? []).map(offer => ({
        ...offer,
        source: offer.source ?? 'contracts',
      })),
    };
    if (!patchedSystems.fleet.fleets) {
      patchedSystems.fleet = { ...patchedSystems.fleet, fleets: {} };
    }
    if (patchedSystems.fleet.maxFleets === undefined) {
      patchedSystems.fleet = { ...patchedSystems.fleet, maxFleets: defaults.systems.fleet.maxFleets };
    }
    // Patch existing ships — add fleetId field if missing; migrate stale activity values
    const VALID_ACTIVITIES = new Set(['idle', 'mining', 'hauling', 'transport']);
    const patchedShips: typeof patchedSystems.fleet.ships = {};
    for (const [id, ship] of Object.entries(patchedSystems.fleet.ships)) {
      const shipWithFleet = ship.fleetId === undefined ? { ...ship, fleetId: null } : ship;
      const activity = VALID_ACTIVITIES.has(shipWithFleet.activity) ? shipWithFleet.activity : 'idle' as const;
      patchedShips[id] = activity !== shipWithFleet.activity ? { ...shipWithFleet, activity } : shipWithFleet;
    }
    patchedSystems.fleet = { ...patchedSystems.fleet, ships: patchedShips };
    // Patch combatLog — added in Phase 2
    if (!patchedSystems.fleet.combatLog) {
      patchedSystems.fleet = { ...patchedSystems.fleet, combatLog: [] };
    }
    // Patch fleet combatOrder — added in Phase 2
    const patchedFleets: typeof patchedSystems.fleet.fleets = {};
    for (const [id, fleet] of Object.entries(patchedSystems.fleet.fleets)) {
      patchedFleets[id] = fleet.combatOrder === undefined ? { ...fleet, combatOrder: null } : fleet;
    }
    patchedSystems.fleet = { ...patchedSystems.fleet, fleets: patchedFleets };

    // Patch factions — added in v3; default to fresh faction state for older saves
    if (!patchedSystems.factions) {
      patchedSystems.factions = defaults.systems.factions;
    }

    // Patch manufacturing — blueprints/researchJobs/copyJobs added in Phase 3
    if (!patchedSystems.manufacturing.blueprints) {
      patchedSystems.manufacturing = { ...patchedSystems.manufacturing, blueprints: defaults.systems.manufacturing.blueprints };
    }
    if (!patchedSystems.manufacturing.researchJobs) {
      patchedSystems.manufacturing = { ...patchedSystems.manufacturing, researchJobs: [] };
    }
    if (!patchedSystems.manufacturing.copyJobs) {
      patchedSystems.manufacturing = { ...patchedSystems.manufacturing, copyJobs: [] };
    }
    const existingBlueprintItemIds = new Set(
      (patchedSystems.manufacturing.blueprints ?? []).map(bp => bp.itemId),
    );
    const missingStarterBlueprints = defaults.systems.manufacturing.blueprints.filter(
      bp => !existingBlueprintItemIds.has(bp.itemId),
    );
    if (missingStarterBlueprints.length > 0) {
      patchedSystems.manufacturing = {
        ...patchedSystems.manufacturing,
        blueprints: [...patchedSystems.manufacturing.blueprints, ...missingStarterBlueprints],
      };
    }
    patchedSystems.market = {
      ...patchedSystems.market,
      prices: { ...(patchedSystems.market.prices ?? {}), ...defaults.systems.market.prices },
    };

    // Patch fleet Phase 4 — discoveries feed, isScanning flag on every fleet; FC-1b cargoHold; FC-3 wings
    if (!patchedSystems.fleet.discoveries) {
      patchedSystems.fleet = { ...patchedSystems.fleet, discoveries: [] };
    }
    const patchedFleets4: typeof patchedSystems.fleet.fleets = {};
    for (const [id, fleet] of Object.entries(patchedSystems.fleet.fleets)) {
      let f = fleet.isScanning === undefined ? { ...fleet, isScanning: false } : fleet;
      if (f.cargoHold === undefined) f = { ...f, cargoHold: {} };
      if (f.hqOffloadStartedAt === undefined) f = { ...f, hqOffloadStartedAt: null };
      if (f.recentTransitArrival === undefined) f = { ...f, recentTransitArrival: null };
      if (!Array.isArray(f.wings)) f = { ...f, wings: [] };
      f = {
        ...f,
        wings: (f.wings ?? []).map(wing => ({
          ...wing,
          commanderId: wing.commanderId ?? null,
          cargoHold: wing.cargoHold ?? {},
          hqOffloadStartedAt: wing.hqOffloadStartedAt ?? null,
          recentTransitArrival: wing.recentTransitArrival ?? null,
          lastEscortCombatAt: wing.lastEscortCombatAt ?? 0,
        })),
      };
      patchedFleets4[id] = f;
    }
    patchedSystems.fleet = { ...patchedSystems.fleet, fleets: patchedFleets4 };

    const recomputedUnlocks   = licenceUnlocks(save.state.licences ?? {});
    const currentTree         = withCurrentShape(save.state);

    // Migrate pilot → corp (FC-1G): old saves had state.pilot, new saves use state.corp
    const migratedCorp: typeof defaults.corp = save.state.corp ?? {
      name:      (save.state as GameState & { pilot?: { name?: string; birthdate?: number } }).pilot?.name ?? defaults.corp.name,
      foundedAt: (save.state as GameState & { pilot?: { name?: string; birthdate?: number; foundedAt?: number } }).pilot?.foundedAt
        ?? (save.state as GameState & { pilot?: { birthdate?: number } }).pilot?.birthdate
        ?? defaults.corp.foundedAt,
    };

    const patchedState: GameState = {
      ...save.state,
      corp:      migratedCorp,
      resources: patchedResources,
      settings:  patchedSettings,
      systems:   patchedSystems,
      unlocks:   { ...patchedUnlocks,  ...recomputedUnlocks },
      modifiers: withTreeModifiers(currentTree, CORP_BASE_MODIFIERS),
      paths:     currentTree.paths,
      notifications: patchedNotifications,
      // Patch galaxy if it was added after this save was written
      galaxy:    save.state.galaxy
        ? {
            ...withoutLegacyPressure(save.state.galaxy),
            npcGroupStates:  save.state.galaxy.npcGroupStates ?? {},
            anomalies:       save.state.galaxy.anomalies       ?? {},
            marketStock:     save.state.galaxy.marketStock     ?? {},
          }
        : defaults.galaxy,
    };

    const { newState, summary } = processOfflineProgress(syncDesigns(withPastXp(patchedState)), Date.now());
    set({
      state: newState,
      offlineSummary: summary.elapsedSeconds >= RETURN_SUMMARY_MIN_SECONDS ? summary : null,
    });
  },

  reconcileElapsedTime: (showSummary = false) => {
    const { state } = get();
    const { newState, summary } = processOfflineProgress(state, Date.now());
    if (summary.elapsedSeconds < 1) return;

    set({
      state: newState,
      offlineSummary: showSummary && summary.elapsedSeconds >= RETURN_SUMMARY_MIN_SECONDS ? summary : null,
    });
  },

  dismissOfflineSummary: () => set({ offlineSummary: null }),

  markNotificationRead: (notificationId) => set((store) => ({
    state: {
      ...store.state,
      notifications: {
        entries: store.state.notifications.entries.map(entry => (
          entry.id === notificationId && entry.readAt === null
            ? { ...entry, readAt: Date.now() }
            : entry
        )),
      },
    },
  })),

  markAllNotificationsRead: () => set((store) => ({
    state: {
      ...store.state,
      notifications: {
        entries: store.state.notifications.entries.map(entry => (
          entry.readAt === null ? { ...entry, readAt: Date.now() } : entry
        )),
      },
    },
  })),

  archiveNotification: (notificationId) => set((store) => ({
    state: {
      ...store.state,
      notifications: {
        entries: store.state.notifications.entries.map(entry => (
          entry.id === notificationId
            ? { ...entry, archivedAt: entry.archivedAt ?? Date.now(), readAt: entry.readAt ?? Date.now() }
            : entry
        )),
      },
    },
  })),

  restoreNotification: (notificationId) => set((store) => ({
    state: {
      ...store.state,
      notifications: {
        entries: store.state.notifications.entries.map(entry => (
          entry.id === notificationId ? { ...entry, archivedAt: null } : entry
        )),
      },
    },
  })),

  archiveReadNotifications: () => set((store) => ({
    state: {
      ...store.state,
      notifications: {
        entries: store.state.notifications.entries.map(entry => (
          entry.readAt !== null && entry.archivedAt === null
            ? { ...entry, archivedAt: Date.now() }
            : entry
        )),
      },
    },
  })),

  clearSave: () => {
    deleteSave();
    set({ state: createUnfoundedState(), offlineSummary: null });
  },
}));

// Export for backwards-compat with any surviving imports

