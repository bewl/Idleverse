import type { FocusId } from '@/game/focus/focus.config';
import type { HistoryState } from '@/types/history.types';
import type { LicencesHeld, LicenceRequirement } from '@/types/licence.types';
import type { PathsState } from '@/types/paths.types';
import type { GalaxyState } from '@/types/galaxy.types';
import type { FactionsState, FleetOrder, PostStash } from '@/types/faction.types';
import type { CombatOrder, CombatLogEntry } from '@/types/combat.types';

// ─── Exploration ───────────────────────────────────────────────────────────

export type AnomalyType = 'ore-pocket' | 'data-site' | 'relic-site' | 'combat-site' | 'wormhole';

export interface Anomaly {
  id: string;
  systemId: string;
  type: AnomalyType;
  name: string;
  /** Lower = harder to scan (takes more fleet sensor-time). */
  signatureRadius: number;
  /** 0–100. Scanning fleets advance this each tick. */
  scanProgress: number;
  /** true once scanProgress reaches 100. */
  revealed: boolean;
  /** true once the site has been looted / mined out / collapsed. */
  depleted: boolean;
  /** Ore pocket: unix-ms when the bonus belt expires. null = not yet activated. */
  bonusExpiresAt: number | null;
  /** Wormhole: destination system ID. */
  linkedSystemId: string | null;
  /** Wormhole: mass units remaining before collapse. */
  massRemaining: number | null;
  /** Wormhole / time-limited anomaly expiry (unix-ms). null = does not expire. */
  expiresAt: number | null;
  /** <summary>When a fleet last fought this hideout without winning (unix-ms); it waits before trying again.</summary> */
  attemptedAt?: number;
  /** <summary>What the site's loot is multiplied by; missing means 1.</summary> */
  lootScale?: number;
  /** <summary>What the strength and loot of the site's guardians are multiplied by; missing means 1.</summary> */
  guardScale?: number;
  /** <summary>A module found nowhere else that the site holds.</summary> */
  uniqueModule?: string;
  /** <summary>True for a cleared hideout whose guardians came back once.</summary> */
  woken?: boolean;
}

export interface DiscoveryEntry {
  id: string;
  timestamp: number;
  anomalyType: AnomalyType;
  anomalyName: string;
  systemId: string;
  systemName: string;
  /** <summary>The fleet that worked the site, for entries recording a worked site.</summary> */
  fleetId?: string;
  /** <summary>The name of the fleet that worked the site.</summary> */
  fleetName?: string;
  /** <summary>What working the site gave the corporation; present only on entries recording a worked site.</summary> */
  loot?: Record<string, number>;
  /** <summary>Marks earned from working the site.</summary> */
  credits?: number;
}

/** <summary>A scanning fleet's stay in one system.</summary> */
export interface SurveyVisit {
  systemId: string;
  /** <summary>Finds after this time belong to the next report.</summary> */
  since: number;
  /** <summary>The signal cycle already reported on.</summary> */
  reported?: number;
}

/** <summary>What a fleet found in one system once every signal there was scanned, sent even when there were none.</summary> */
export interface SurveyReport {
  id: string;
  timestamp: number;
  fleetId: string;
  fleetName: string;
  systemId: string;
  systemName: string;
  /** <summary>The kinds of site the fleet worked.</summary> */
  worked: AnomalyType[];
  /** <summary>The kinds of site it found and could not work.</summary> */
  left: AnomalyType[];
  /** <summary>How many signals the system held this cycle, worked or not.</summary> */
  signals: number;
  loot: Record<string, number>;
  credits: number;
  /** <summary>The system it scans next, or null when it waits for fresh signals.</summary> */
  nextSystemId: string | null;
}

// ─── Resource ──────────────────────────────────────────────────────────────

export interface ResourceDefinition {
  id: string;
  name: string;
  category: string;
  tier: 1 | 2 | 3 | 4 | 5;
  precision: number;
  description: string;
  isHidden?: boolean;
}

export type RewardSourceType = 'combat' | 'mining' | 'anomaly' | 'mission';

export type ItemRarity = 'common' | 'uncommon' | 'rare' | 'epic';

export interface RewardItemRolls {
  effects?: Record<string, number>;
}

export interface RewardItemSource {
  type: RewardSourceType;
  id: string;
  name: string;
  acquiredAt: number;
}

export interface RewardInventoryItem {
  id: string;
  definitionId: string;
  rarity: ItemRarity;
  quantity: number;
  stackable: boolean;
  source: RewardItemSource;
  rolls?: RewardItemRolls;
}

export interface RewardHistoryItemEntry {
  definitionId: string;
  rarity: ItemRarity;
  quantity: number;
}

export interface RewardHistoryEntry {
  id: string;
  timestamp: number;
  sourceType: RewardSourceType;
  sourceId: string;
  sourceName: string;
  creditsEarned: number;
  resourceRewards: Record<string, number>;
  itemRewards: RewardHistoryItemEntry[];
}

export interface RewardsState {
  inventory: RewardInventoryItem[];
  history: RewardHistoryEntry[];
  discoveredDefinitionIds: Record<string, boolean>;
}

// ─── Skills ────────────────────────────────────────────────────────────────

export type SkillCategory = 'spaceship' | 'mining' | 'industry' | 'science' | 'electronics' | 'trade';

export interface SkillEffect {
  /** Key into GameState.modifiers, e.g. 'mining-yield', 'reprocessing-efficiency'. */
  modifier: string;
  /** Added to the modifier per skill level owned. */
  valuePerLevel: number;
}

export interface SkillDefinition {
  id: string;
  name: string;
  description: string;
  category: SkillCategory;
  /** Training time rank (1–5). Level training time = SKILL_LEVEL_SECONDS[level-1] × rank. */
  rank: 1 | 2 | 3 | 4 | 5;
  effects: SkillEffect[];
  /** skillId → minimum level required before this skill can be trained. */
  prerequisiteSkills?: Record<string, number>;
}

// ─── Mining ────────────────────────────────────────────────────────────────

export type OreSecurityTier = 'highsec' | 'lowsec' | 'nullsec';

export interface OreBeltDefinition {
  id: string;
  name: string;
  description: string;
  securityTier: OreSecurityTier;
  outputs: Array<{ resourceId: string; baseRate: number }>;
  requiredLicence?: LicenceRequirement;
  /** Total ore units in the belt before it is exhausted. */
  poolSize: number;
  /** Seconds until the belt respawns after being exhausted. */
  respawnSeconds: number;
}

export interface MiningUpgradeDefinition {
  id: string;
  name: string;
  description: string;
  category: 'laser' | 'drone' | 'yield' | 'hull';
  systemId: 'mining';
  baseCost: Record<string, number>;
  maxLevel: number;
  effects: Record<string, number>;
}

export interface MiningState {
  targets: Record<string, boolean>;           // beltId → active
  upgrades: Record<string, number>;           // upgradeId → level
  lifetimeProduced: Record<string, number>;
  /** Ore currently in the hold, waiting to be hauled to inventory. */
  oreHold: Record<string, number>;
  /** Remaining ore pool per belt (undefined = full). */
  beltPool: Record<string, number>;
  /** Unix-ms timestamp when each depleted belt will respawn (0 = not depleted). */
  beltRespawnAt: Record<string, number>;
  /** Unix-ms timestamp of the last auto/manual haul. */
  lastHaulAt: number;
}

// ─── Reprocessing ──────────────────────────────────────────────────────────

export interface ReprocessingJob {
  oreId: string;
  amount: number;
  progress: number; // seconds elapsed
  /** True if this batch was added by the auto-reprocessing system. */
  isAuto?: boolean;
}

export interface ReprocessingState {
  queue: ReprocessingJob[];
  /** Ores for which auto-reprocessing is enabled. */
  autoTargets: Record<string, boolean>;
  /** Minimum ore units to keep in inventory before auto-reprocessing the rest. */
  autoThreshold: Record<string, number>;
}

// ─── Manufacturing ─────────────────────────────────────────────────────────

export interface ManufacturingRecipeDefinition {
  id: string;
  name: string;
  description: string;
  inputs: Record<string, number>;
  outputs: Record<string, number>;
  timeCost: number;
  category: 'component' | 'ship' | 'module' | 'ammo';
  requiredLicence?: LicenceRequirement;
  /** True for T2 recipes — requires a corresponding T2 BPC to queue the job. */
  isTech2?: boolean;
}

export interface ManufacturingJob {
  recipeId: string;
  progress: number;
  quantity: number;
  /** If set, this BPC is consumed (runs decremented) on job completion. */
  blueprintId?: string;
}

// ─── Blueprints & Research ─────────────────────────────────────────────────

export interface Blueprint {
  id: string;
  /** Recipe ID this blueprint corresponds to (e.g. 'recipe-ship-frigate'). */
  itemId: string;
  tier: 1 | 2;
  type: 'original' | 'copy';
  /** 0–10; applies to originals only. Level 5 grants a corresponding T2 BPO. */
  researchLevel: number;
  /** null = unlimited (originals); number = remaining runs (copies). */
  copiesRemaining: number | null;
  /** True while being researched or copied — prevents concurrent operations. */
  isLocked: boolean;
}

export interface ResearchJob {
  id: string;
  blueprintId: string;
  targetLevel: number;
  /** Seconds elapsed since job started. */
  progress: number;
  /** Pre-computed total time in seconds for this level. */
  totalTime: number;
}

export interface CopyJob {
  id: string;
  blueprintId: string;
  /** How many runs the resulting BPC will have. */
  runs: number;
  progress: number;
  totalTime: number;
}

export interface ManufacturingState {
  queue: ManufacturingJob[];
  completedCount: Record<string, number>;
  blueprints: Blueprint[];
  researchJobs: ResearchJob[];
  copyJobs: CopyJob[];
}

// ─── Market ────────────────────────────────────────────────────────────────

export interface MarketState {
  /** Current NPC buy prices per unit in Credits (what NPC pays player). */
  prices: Record<string, number>;
  lastTickAt: number;
  /** Auto-sell settings per resource: auto-sell surplus above threshold. */
  autoSell: Record<string, { enabled: boolean; threshold: number }>;
  /** Lifetime marks earned per resource from manual and auto sells. */
  lifetimeSold: Record<string, number>;
  /** Lifetime Credits spent per resource from direct market purchases. */
  lifetimeBought: Record<string, number>;
  /** <summary>Goods the corporation owns that wait at stations away from HQ, by system then good. Missing when there are none.</summary> */
  stationGoods?: Record<string, Record<string, PostStash>>;
  /** <summary>Goods on their way with paid couriers. Missing when there are none.</summary> */
  shipments?: CourierShipment[];
  /** <summary>How many couriers the corporation has hired, used to number shipments.</summary> */
  shipmentCount?: number;
}

/** <summary>Goods a paid courier is flying between two systems. Couriers always arrive with everything.</summary> */
export interface CourierShipment {
  id: string;
  fromSystemId: string;
  toSystemId: string;
  /** <summary>Units and cost of each good, with the courier's fee shared into the costs.</summary> */
  goods: Record<string, PostStash>;
  fee: number;
  path: string[];
  departedAt: number;
  arrivesAt: number;
}

// ─── Notifications / Inbox ───────────────────────────────────────────────

export type NotificationCategory =
  | 'progression'
  | 'industry'
  | 'fleet'
  | 'combat'
  | 'exploration'
  | 'economy'
  | 'faction'
  | 'system';

export type NotificationKind = 'alert' | 'message' | 'update';

export type NotificationSeverity = 'critical' | 'warning' | 'success' | 'info' | 'queued';

export type NotificationTargetPanelId =
  | 'overview'
  | 'inbox'
  | 'corporations'
  | 'paths'
  | 'licences'
  | 'tree'
  | 'mining'
  | 'manufacturing'
  | 'reprocessing'
  | 'market'
  | 'fleet'
  | 'starmap'
  | 'system';

export type NotificationTargetEntityType = 'fleet' | 'pilot' | 'ship' | 'wing' | 'licence' | 'resource' | 'system' | 'anomaly' | 'panel';

export interface NotificationFocusTarget {
  panelId: NotificationTargetPanelId;
  entityType: NotificationTargetEntityType;
  entityId: string;
  panelSection?: string;
  parentEntityId?: string;
}

export interface NotificationEntry {
  id: string;
  category: NotificationCategory;
  kind: NotificationKind;
  severity: NotificationSeverity;
  title: string;
  body: string;
  createdAt: number;
  readAt: number | null;
  archivedAt: number | null;
  sourceSystem: string;
  sourceKey?: string;
  actionLabel?: string;
  focusTarget?: NotificationFocusTarget;
}

export interface NotificationState {
  entries: NotificationEntry[];
}

// ─── Trade Routes ────────────────────────────────────────────────────────────

export interface TradeRoute {
  id: string;
  name: string;
  /** Fleet group assigned to run this route autonomously. */
  fleetId: string;
  fromSystemId: string;
  toSystemId: string;
  resourceId: string;
  /** Units to buy at fromSystem and sell at toSystem per run. */
  amountPerRun: number;
  /** Whether the route is actively running (false = paused). */
  enabled: boolean;
  /** Units currently in transit (bought at fromSystem, not yet sold at toSystem). */
  inTransit: number;
  /** <summary>When the run being flown loaded its cargo.</summary> */
  runStartedAt?: number;
  /** Total marks cost paid to purchase the in-transit cargo. Used to compute run profit. */
  buyCostForTransit: number;
  /** marks profit from the most recently completed run. null = no run completed yet. */
  lastRunProfit: number | null;
  /** Total runs completed since route creation. */
  totalRunsCompleted: number;
  /**
   * What the route does with its cargo. 'trade' (the default) buys at fromSystem and sells at toSystem.
   * 'export' loads goods from the corporation's own stock at HQ (fromSystem) instead of buying them; lastRunProfit is the gain over selling them at HQ.
   * 'import' buys at fromSystem and keeps the cargo at HQ (toSystem) for industry instead of selling it; lastRunProfit is the saving over buying at HQ.
   */
  mode?: TradeRouteMode;
  /** <summary>How the route's next run looked when it was last judged, before loading cargo.</summary> */
  health?: TradeRouteHealth;
  /** <summary>Whether the route pauses itself before a run that would lose money. Missing means on.</summary> */
  autoPause?: boolean;
  /** <summary>True while the route is paused because its next run would have lost money; it restarts by itself once the margin recovers.</summary> */
  pausedForLoss?: boolean;
  /** <summary>While paused for loss, when its predicted margin turned healthy, or null while it is not.</summary> */
  healthySince?: number | null;
  /** <summary>True when the route loads its cargo from the storage of the corporation Depot or Outpost at fromSystem instead of buying or loading at HQ.</summary> */
  pickFromPost?: boolean;
  /** <summary>True when the route unloads its cargo into the storage of the corporation Depot or Outpost at toSystem instead of selling it or keeping it at HQ.</summary> */
  dropAtPost?: boolean;
  /** <summary>The systems the loaded fleet flies through on its way to toSystem, kept from departure until pirate ambushes along it are settled on arrival. Missing or null when nothing is pending.</summary> */
  ladenPath?: string[] | null;
  /** <summary>The most recent pirate ambush on this route, or null when there has been none.</summary> */
  lastAmbush?: RouteAmbush | null;
  /** <summary>The cost of all cargo pirates have taken from this route.</summary> */
  pirateLossTotal?: number;
  /** <summary>What the route carries and where from its next empty return on. Missing when nothing is about to change.</summary> */
  nextRun?: TradeRouteChange;
  /** <summary>When the route last took on a new run, in milliseconds.</summary> */
  changedAt?: number;
  /** <summary>The supply contract the route delivers to. It is paid the contract's price, and the route ends with the contract.</summary> */
  contractId?: string;
  /** <summary>The runs a route with several stops flies in turn, each starting once the one before is sold. Missing on a route with one run.</summary> */
  legs?: RouteLeg[];
  /** <summary>Which of the runs the route is on, counted from 0.</summary> */
  legIndex?: number;
  /** <summary>The recipe a supply line keeps the factory building, from the inputs it brings to HQ.</summary> */
  recipeId?: string;
  /** <summary>When a supply line last looked for the best markets.</summary> */
  plannedAt?: number;
  /** <summary>True while a supply line buys nothing because a round would earn too little.</summary> */
  waitsForPrices?: boolean;
  /** <summary>What NPC convoys have paid to fly along, in marks.</summary> */
  escortEarned?: number;
}

/** <summary>One run of a trade route with several stops.</summary> */
export interface RouteLeg {
  /** <summary>What the run does with its cargo, as on the route itself; missing buys and sells.</summary> */
  mode?: TradeRouteMode;
  fromSystemId: string;
  toSystemId: string;
  resourceId: string;
  amountPerRun: number;
}

/** <summary>A change to what a trade route carries and where it buys and sells.</summary> */
export interface TradeRouteChange {
  name: string;
  /** <summary>Where the changed route buys. Missing keeps the system it buys in now.</summary> */
  fromSystemId?: string;
  toSystemId: string;
  resourceId: string;
  amountPerRun: number;
}

/** <summary>How a trade route's next run looks at current prices: a healthy margin, a thin one under 5%, or a loss.</summary> */
export type TradeRouteHealth = 'healthy' | 'thin' | 'losing';

/** <summary>What a trade route does with its cargo: buy and sell, sell the corporation's own goods, or bring goods home for industry.</summary> */
export type TradeRouteMode = 'trade' | 'export' | 'import';

// ─── Fleet ─────────────────────────────────────────────────────────────────

export type ShipClass =
  | 'shuttle' | 'frigate' | 'mining-frigate'
  | 'destroyer' | 'cruiser' | 'battleship'
  | 'exhumer' | 'hauler';

export type FleetActivity = 'idle' | 'mining' | 'hauling' | 'transport';

export type ShipRole = 'tank' | 'dps' | 'support' | 'scout' | 'unassigned';
export type FleetDoctrine = 'balanced' | 'brawl' | 'sniper' | 'shield-wall' | 'stealth-raid';

export interface ShipDefinition {
  id: string;
  name: string;
  shipClass: ShipClass;
  description: string;
  miningYieldMultiplier: number;
  cargoCapacity: number;
  missionIncomePerSecond: number;
  requiredLicence?: LicenceRequirement;
}

export interface ShipInstance {
  id: string;
  shipDefinitionId: string;
  customName?: string;
  activity: FleetActivity;
  assignedBeltId?: string;
  assignedPilotId: string | null;
  systemId: string;
  fittedModules: { high: string[]; mid: string[]; low: string[] };
  deployedAt: number;
  /** Active autonomous movement order. null = ship stays put. Only used for ships NOT in a fleet group. */
  fleetOrder: FleetOrder | null;
  /** The fleet group this ship belongs to, or null if standalone. */
  fleetId: string | null;
  /** Combat role assigned to this ship. Affects doctrine multipliers. */
  role: ShipRole;
  /** Hull damage percentage (0–100). Higher = reduced combat effectiveness. */
  hullDamage: number;
}

// ─── Fleet Wings ──────────────────────────────────────────────────────────

export type WingType = 'mining' | 'hauling' | 'combat' | 'recon' | 'industrial';

export interface RecentTransitArrival {
  fromSystemId: string;
  toSystemId: string;
  arrivedAt: number;
}

export interface FleetWing {
  id: string;
  name: string;
  type: WingType;
  /** IDs of ships assigned to this wing. A ship belongs to at most one wing. */
  shipIds: string[];
  /** Pilot ID of the wing commander, or null if none. */
  commanderId: string | null;
  /** Ore currently stored in this wing's hold. Used by hauling wings. */
  cargoHold: Record<string, number>;
  /** Combat wing that escorts this wing on haul trips. */
  escortWingId: string | null;
  /** True while this wing's ships are dispatched on a haul trip to HQ. */
  isDispatched: boolean;
  /** System the wing departed from — used to issue the return trip. */
  haulingOriginSystemId: string | null;
  /** Timestamp (ms) when HQ offloading started for this detached wing. */
  hqOffloadStartedAt?: number | null;
  /** Most recent completed inter-system arrival for local scene presentation. */
  recentTransitArrival?: RecentTransitArrival | null;
  /** Timestamp (ms) of the last detached escort combat engagement for this wing convoy. */
  lastEscortCombatAt: number;
  /** <summary>The path of the haul trip this wing is flying to HQ, settled for pirate ambushes on arrival. Missing or null when not hauling.</summary> */
  ladenPath?: string[] | null;
}

// ─── Player Fleet (named group of ships) ───────────────────────────────────

/** <summary>The outcome of a pirate ambush on a loaded trade route.</summary> */
export interface RouteAmbush {
  systemId: string;
  groupName: string;
  /** <summary>True when the route's security wing drove the pirates off.</summary> */
  victory: boolean;
  unitsLost: number;
  /** <summary>The cost of the cargo taken.</summary> */
  valueLost: number;
  bountyEarned: number;
  at: number;
}

/**
 * A named group of ships that travel and receive orders as a single unit.
 * The fleet has one shared position (currentSystemId) and one active order.
 */
export interface PlayerFleet {
  id: string;
  name: string;
  /** <summary>When the fleet was formed. Missing on fleets from before this was kept.</summary> */
  createdAt?: number;
  /** IDs of ships assigned to this fleet. */
  shipIds: string[];
  /** Where the fleet is currently located. */
  currentSystemId: string;
  /** Active movement order for the whole fleet. null = fleet is stationary. */
  fleetOrder: FleetOrder | null;
  /** Maximum single-hop jump range in LY, computed from the hull composition. */
  maxJumpRangeLY: number;
  /** Combat doctrine governing how ships fight together. */
  doctrine: FleetDoctrine;
  /** Active combat engagement order. null = fleet is not engaged. */
  combatOrder: CombatOrder | null;
  /** <summary>When the fleet last fought under a combat order, in milliseconds. A patrol regroups from here, even when it is ordered out again.</summary> */
  lastFightAt?: number;
  /** <summary>Patrol fights and hunts won in a row. Only kept while a skill pays for them.</summary> */
  winStreak?: number;
  /** When true the fleet is actively scanning its current system for anomalies. */
  isScanning: boolean;
  /** <summary>The system the fleet was sent to scan. Once a system is worked out, the fleet scans on within a few jumps of here. Missing on fleets that stay where they are.</summary> */
  surveyAnchorId?: string;
  /** <summary>The visit a scanning fleet is on: where, since when, and the signal cycle it last reported on. Missing until its scan starts.</summary> */
  surveyVisit?: SurveyVisit;
  /** Ore currently held in this fleet's cargo holds, waiting to haul to HQ. */
  cargoHold: Record<string, number>;
  /** The system the fleet was mining when auto-haul fired. Used to return the fleet after unloading. */
  miningOriginSystemId?: string;
  /** Timestamp (ms) when HQ offloading started for a whole-fleet auto-haul trip. */
  hqOffloadStartedAt?: number | null;
  /** Most recent completed inter-system arrival for local scene presentation. */
  recentTransitArrival?: RecentTransitArrival | null;
  /** Pilot ID of the designated fleet commander, or null if none. */
  commanderId: string | null;
  /** Sub-groups of ships organized by role. Empty array = no wings defined. */
  wings: FleetWing[];
  /** <summary>Another fleet this one is waiting to join as its security wing; the two merge once both are stopped in the same system. Missing or null when not joining.</summary> */
  joinFleetId?: string | null;
  /** <summary>The path of the loaded trip home the fleet is flying, settled for pirate ambushes when it reaches HQ. Missing or null when not hauling.</summary> */
  ladenPath?: string[] | null;
  /** <summary>The last hour in which pirates were rolled against this fleet's miners, counted in raid intervals since the epoch.</summary> */
  lastRaidBucket?: number;
  /** <summary>The fleet's most recent pirate encounter while mining or hauling ore home.</summary> */
  lastRaid?: RouteAmbush | null;
  /** <summary>The value of all ore pirates have taken from this fleet.</summary> */
  pirateLossValue?: number;
  /** <summary>Work the fleet starts when it reaches a system, such as mining the belt it was sent for. Missing when there is none.</summary> */
  arrivalTask?: FleetArrivalTask;
  /** <summary>The freight run the fleet is on, bringing goods from a station to another system. Missing or null when it has none.</summary> */
  freight?: FleetFreight | null;
  /** <summary>The constellation the fleet is charting, as a star chart key; missing when it is not charting one.</summary> */
  chartingKey?: string;
  /** <summary>When the fleet comes back from its expedition; missing unless it is on one. Until then it takes no orders.</summary> */
  awayUntil?: number;
}

/** <summary>A fleet's run to bring goods waiting at a station to another system, in as many trips as it takes.</summary> */
export interface FleetFreight {
  /** <summary>Flying to the goods, flying with them, or going back to the belt the fleet was mining.</summary> */
  phase: 'collect' | 'deliver' | 'return';
  fromSystemId: string;
  toSystemId: string;
  /** <summary>The goods to bring, by resource id.</summary> */
  goods: string[];
  /** <summary>What is aboard now: units and cost of each good.</summary> */
  cargo: Record<string, PostStash>;
  /** <summary>The path flown with goods aboard, settled for pirate ambushes when they are unloaded.</summary> */
  ladenPath?: string[] | null;
  /** <summary>Where the fleet was mining before the run, to go back to; null when it was not mining.</summary> */
  returnSystemId?: string | null;
}

/** <summary>Work a fleet was given for when it arrives: its wing starts mining a belt in that system.</summary> */
export interface FleetArrivalTask {
  type: 'mine';
  systemId: string;
  wingId: string;
  beltId: string;
}

// ─── Pilot ─────────────────────────────────────────────────────────────────

export type PilotTrainingFocus = 'mining' | 'combat' | 'hauling' | 'exploration' | 'balanced';

export interface PilotSkillQueueEntry {
  skillId: string;
  targetLevel: 1 | 2 | 3 | 4 | 5;
}

export interface PilotSkillState {
  /** Current level per pilot-trainable skill (0 = untrained). */
  levels: Record<string, number>;
  queue: PilotSkillQueueEntry[];
  activeSkillId: string | null;
  /** Seconds elapsed training the current active level. */
  activeProgress: number;
  /** When set, idle system will auto-select training from this focus tree. */
  idleTrainingFocus: PilotTrainingFocus | null;
}

export interface PilotStats {
  oreMinedTotal: number;
  iskEarnedTotal: number;
  systemsVisited: number;
  combatKills: number;
}

// ─── Commander Skills ──────────────────────────────────────────────────────

export interface CommanderSkillQueueEntry {
  skillId: string;
  targetLevel: 1 | 2 | 3 | 4 | 5;
}

export interface CommanderSkillState {
  /** Trained command skill levels (0 = untrained). */
  levels: Record<string, number>;
  queue: CommanderSkillQueueEntry[];
  activeSkillId: string | null;
  /** Seconds elapsed training the current active level. */
  activeProgress: number;
}

export interface PilotInstance {
  id: string;
  name: string;
  isPlayerPilot: boolean;
  portraitSeed: number;
  backstory: string;
  hiredAt: number;
  status: 'idle' | 'active' | 'docked' | 'incapacitated';
  currentSystemId: string;
  assignedShipId: string | null;
  skills: PilotSkillState;
  /** 0–100. Below 30 incurs performance penalty; above 80 grants bonus. */
  morale: number;
  experience: number;
  stats: PilotStats;
  /** marks per real day. 0 for the player pilot. */
  payrollPerDay: number;
  /** Command skill training state. Active only when this pilot is a designated fleet commander. */
  commandSkills: CommanderSkillState;
}

export interface PilotRecruitmentOffer {
  id: string;
  pilotSeed: number;
  name: string;
  trainingFocus: PilotTrainingFocus;
  hiringCost: number;
  payrollPerDay: number;
  backstory: string;
  previewSkills: Record<string, number>;
  source?: 'contracts' | 'milestone';
  sourceLabel?: string;
  recommendationReason?: string;
  milestoneId?: string;
}

export interface ModuleDefinition {
  id: string;
  name: string;
  description: string;
  slotType: 'high' | 'mid' | 'low';
  /** Key → additive multiplier bonus applied while fitted. */
  effects: Record<string, number>;
  buildCost: Record<string, number>;
  /** <summary>True for a module that is only ever found, never built or traded.</summary> */
  unique?: boolean;
}

export interface HullDefinition {
  id: string;
  name: string;
  shipClass: ShipClass;
  description: string;
  /** Resource id for this hull (e.g. 'ship-frigate'). */
  resourceId: string;
  baseMiningBonus: number;
  baseCombatRating: number;
  baseCargoMultiplier: number;
  warpSpeedBonus: number;
  moduleSlots: { high: number; mid: number; low: number };
  requiredPilotSkill?: { skillId: string; minLevel: number };
  /** Base sensor strength contributed to fleet scanning each tick. */
  baseSensorStrength: number;
}

export interface FleetState {
  ships: Record<string, ShipInstance>;
  pilots: Record<string, PilotInstance>;
  recruitmentOffers: PilotRecruitmentOffer[];
  recruitmentMilestones: Record<string, boolean>;
  /** Named fleet groups (ships travel as a unit under one order). */
  fleets: Record<string, PlayerFleet>;
  /** Maximum number of concurrent fleet groups the player may command. */
  maxFleets: number;
  /** Recent combat engagements across all fleets. */
  combatLog: CombatLogEntry[];
  /** Autonomous inter-system trade routes. */
  tradeRoutes: TradeRoute[];
  /** Anomaly discoveries log (most recent first, capped at 50). */
  discoveries: DiscoveryEntry[];
  /** <summary>What each finished scan of a system came to, most recent first. Missing until the first one.</summary> */
  surveyReports?: SurveyReport[];
}

// ─── Structures ────────────────────────────────────────────────────────────

export interface StructureDefinition {
  id: string;
  name: string;
  description: string;
  baseCost: Record<string, number>;
  maxLevel: number;
  effects: Record<string, number>;
}

export interface StructuresState {
  levels: Record<string, number>;
}

// ─── Corp Director ────────────────────────────────────────────────────────

export interface CorpState {
  name: string;
  foundedAt: number; // ms timestamp
  /** <summary>A short line about the corporation, written by the player.</summary> */
  motto?: string;
  /** <summary>The corporation's main line of business; missing for one founded before focuses existed that has not picked one.</summary> */
  focus?: FocusId;
  /** <summary>Further lines of business it follows at the same time, in the order they were added.</summary> */
  moreFocuses?: FocusId[];
  /** <summary>True while a new game waits for the player to describe the corporation.</summary> */
  awaitingFounding?: boolean;
}

/** @deprecated Use CorpState --- kept for save migration */
export type PilotState = CorpState;

// ─── Settings ──────────────────────────────────────────────────────────────

export interface GameSettings {
  autoSave: boolean;
  autoSaveInterval: number;
  audioEnabled: boolean;
  /** Master audio volume in the range 0..1. */
  masterVolume: number;
}

// ─── Global game state ─────────────────────────────────────────────────────

export interface GameSystems {
  mining: MiningState;
  reprocessing: ReprocessingState;
  manufacturing: ManufacturingState;
  market: MarketState;
  fleet: FleetState;
  rewards: RewardsState;
  structures: StructuresState;
  factions: FactionsState;
}

export interface GameState {
  version: number;
  lastUpdatedAt: number;
  corp: CorpState;
  /** @deprecated legacy field - present only during save migration */
  pilot?: PilotState;
  resources: Record<string, number>;
  systems: GameSystems;
  unlocks: Record<string, boolean>;
  /** <summary>The licences the corporation bought; missing in saves from before there were licences.</summary> */
  licences?: LicencesHeld;
  /** The bonuses every corporation has, plus those of its skill trees. */
  modifiers: Record<string, number>;
  notifications: NotificationState;
  settings: GameSettings;
  galaxy: GalaxyState;
  /** <summary>Ranks, contracts, charters and the rest of what the four paths open; missing until something has been counted.</summary> */
  paths?: PathsState;
  /** <summary>What was recorded about the corporation's past; missing until the first tick.</summary> */
  history?: HistoryState;
}

// ─── Save / Offline ────────────────────────────────────────────────────────

export interface SaveFile {
  version: number;
  savedAt: number;
  state: GameState;
}

export interface OfflineSummary {
  elapsedSeconds: number;
  resourcesGained: Record<string, number>;
  completedManufacturing: Record<string, number>;
  wasCapped: boolean;
  /** How many ore-hold hauls were triggered during offline simulation. */
  oreHoldFilled: number;
  /** Net worth (marks plus HQ stock at sale value) when the break began. */
  netWorthBefore?: number;
  /** marks held when the break began. */
  creditsBefore?: number;
}

