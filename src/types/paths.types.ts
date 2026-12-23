import type { FocusId } from '@/game/focus/focus.config';

/** <summary>What the corporation has done that rank goals count. Counts only go up.</summary> */
export type PathCounter =
  | 'fightsWon' | 'fightLessons' | 'leadersBeaten' | 'protectionDone' | 'strongholdsTaken'
  | 'sitesWorked' | 'chainsFinished' | 'chartsDone' | 'deepExpeditions'
  | 'tradeEarned' | 'loansRepaid' | 'supplyFilled' | 'partnersAtOnce'
  | 'jobsFinished' | 'factorySeconds' | 'bulkDelivered' | 'techDelivered' | 'designsSold';

/** <summary>Money borrowed against the corporation's ships and stock.</summary> */
export interface Loan {
  id: string;
  /** <summary>Marks received.</summary> */
  amount: number;
  /** <summary>Marks still to pay back, fee included.</summary> */
  owed: number;
  borrowedAt: number;
  dueAt: number;
  /** <summary>True once a due date passed without enough marks in the bank.</summary> */
  late?: boolean;
}

/** <summary>What a contract asks for: guarding a system, a delivery to a market, or goods handed over at HQ or a corporation Outpost.</summary> */
export type ContractKind = 'protect' | 'supply' | 'bulk' | 'tech' | 'warship';

/** <summary>A job for a corporation or faction, on offer or taken: what, where, by when and for how much.</summary> */
export interface Contract {
  id: string;
  kind: ContractKind;
  /** <summary>The NPC corporation that pays, or null when a faction does.</summary> */
  corpId: string | null;
  /** <summary>The faction that pays, for warship orders.</summary> */
  factionId?: string;
  /** <summary>The system to guard, the market to deliver to, or where the goods are handed over.</summary> */
  systemId: string;
  /** <summary>Hours from taking it to its deadline.</summary> */
  dueHours: number;
  resourceId?: string;
  units?: number;
  unitPrice?: number;
  /** <summary>Hours to stand guard.</summary> */
  guardHours?: number;
  payPerHour?: number;
  /** <summary>Paid once when the job is complete.</summary> */
  bonus?: number;
  /** <summary>The combat rating a guarding fleet needs.</summary> */
  minRating?: number;
  /** <summary>When it was taken; missing on an offer.</summary> */
  takenAt?: number;
  dueAt?: number;
  /** <summary>Units delivered so far.</summary> */
  delivered?: number;
  /** <summary>Hours guarded so far.</summary> */
  guarded?: number;
  /** <summary>The fleet that guards.</summary> */
  fleetId?: string;
  /** <summary>Marks paid out so far.</summary> */
  paid?: number;
}

/** <summary>A trail of sites, each pointing to the next.</summary> */
export interface SiteChain {
  id: string;
  name: string;
  /** <summary>The site it waits at, counted from 1.</summary> */
  step: number;
  steps: number;
  systemId: string;
  foundAt: number;
}

/** <summary>How far a stronghold has been fought down.</summary> */
export interface StrongholdProgress {
  systemId: string;
  strength: number;
  /** <summary>Stages cleared so far.</summary> */
  stage: number;
  /** <summary>Damage done to the stage being fought.</summary> */
  damage: number;
  /** <summary>When it was taken; only kept for a corporation with the skill that lets it come back.</summary> */
  takenAt?: number;
}

/** <summary>A fleet's trip through wormholes: how far, with what, and what it has found so far.</summary> */
export interface Expedition {
  id: string;
  fleetId: string;
  /** <summary>The system whose wormhole it went through.</summary> */
  doorId: string;
  startedAt: number;
  /** <summary>When it goes in, after flying to the wormhole.</summary> */
  enteredAt: number;
  /** <summary>Wormholes to go before it returns.</summary> */
  depth: number;
  supplies: number;
  /** <summary>Wormholes gone through so far.</summary> */
  reached: number;
  /** <summary>What it carries home, marks included.</summary> */
  haul: Record<string, number>;
  returnsAt: number;
  /** <summary>When it turned back early.</summary> */
  turnedAt?: number;
  /** <summary>Hours from going in to the last wormhole, when skills changed them.</summary> */
  outHours?: number;
  /** <summary>Hours home from the last wormhole, when skills changed them.</summary> */
  backHours?: number;
  /** <summary>Wormholes passed over at the start.</summary> */
  skipped?: number;
}

/** <summary>An NPC corporation that pays a share of its trade for daily deliveries.</summary> */
export interface Partner {
  corpId: string;
  resourceId: string;
  unitsPerDay: number;
  payPerHour: number;
  since: number;
  /** <summary>When the current day's delivery is due.</summary> */
  dayEndsAt: number;
  /** <summary>Units delivered in the current day.</summary> */
  delivered: number;
  /** <summary>Days with a full delivery.</summary> */
  daysKept: number;
  /** <summary>Days in a row without one.</summary> */
  daysMissed: number;
}

/** <summary>What a ship design can be good at, each at a cost elsewhere on the ship.</summary> */
export type DesignTrait = 'guns' | 'holds' | 'lasers' | 'drive' | 'sensors' | 'mounts';

/** <summary>A ship of the corporation's own design.</summary> */
export interface ShipDesign {
  id: string;
  name: string;
  hullId: string;
  traits: DesignTrait[];
  createdAt: number;
  /** <summary>Ships of it sold so far.</summary> */
  sold: number;
}

/** <summary>The four sets of steps a region charter's points go into.</summary> */
export type CharterBranch = 'war' | 'survey' | 'port' | 'forge';

/** <summary>Things a charter can turn off in its region.</summary> */
export type QuietRule = 'raids' | 'ambushes' | 'guardians';

/** <summary>How a charter's points are spent: steps taken in each branch, and quiet rules.</summary> */
export interface CharterPlan {
  steps: Record<CharterBranch, number>;
  quiet: QuietRule[];
}

/** <summary>The corporation's charter over one region.</summary> */
export interface Charter {
  regionIndex: number;
  /** <summary>The system of the Outpost that holds it.</summary> */
  systemId: string;
  openedAt: number;
  /** <summary>Points bought so far.</summary> */
  points: number;
  /** <summary>The plan in force.</summary> */
  plan: CharterPlan;
  /** <summary>True for the one region that can have more points once every path is at rank 5.</summary> */
  capital?: boolean;
  /** <summary>A new plan and when it takes effect.</summary> */
  next?: { plan: CharterPlan; at: number };
}

/** <summary>A belt made rich by claiming an ore pocket, and until when.</summary> */
export interface Claim {
  systemId: string;
  beltId: string;
  until: number;
  /** <summary>True for a claim a skill gave. It doesn't count towards the claims the corporation can hold.</summary> */
  free?: boolean;
}

/** <summary>One thing the ranks, contracts and charters did, told in Activity.</summary> */
export interface PathNews {
  title: string;
  body: string;
  at: number;
  tone: 'good' | 'plain' | 'bad';
  /** <summary>True when it should also pop up on screen.</summary> */
  toast?: boolean;
  /** <summary>The system to show on the map, if it is about a place.</summary> */
  systemId?: string;
  /** <summary>The path whose skill tree it is about, if it is about skill points.</summary> */
  tree?: FocusId;
}

/** <summary>Everything the four paths save: what was counted, and what each unlocked part keeps track of.</summary> */
export interface PathsState {
  counts: Partial<Record<PathCounter, number>>;
  /** <summary>The rank each path had when Activity last told of it, by focus id.</summary> */
  toldRanks?: Record<string, number>;
  loans?: Loan[];
  contracts?: Contract[];
  /** <summary>Offers taken while they were still on the board, by id, with when they leave it.</summary> */
  takenOffers?: Record<string, number>;
  /** <summary>Influence earned and not yet spent, by region index.</summary> */
  influence?: Record<number, number>;
  charters?: Charter[];
  /** <summary>When each named leader was beaten in the last hour, by id.</summary> */
  leaderWins?: Record<string, number>;
  chains?: SiteChain[];
  /** <summary>Progress against strongholds still standing, by stronghold id.</summary> */
  strongholds?: Record<string, StrongholdProgress>;
  expeditions?: Expedition[];
  partners?: Partner[];
  designs?: ShipDesign[];
  /** <summary>Designs ever saved, so a new one never reuses an id.</summary> */
  designsMade?: number;
  /** <summary>The newest entry of the discoveries log already counted.</summary> */
  lastDiscoveryId?: string;
  /** <summary>What became of each finished star chart, by chart key.</summary> */
  charts?: Record<string, 'sold' | 'kept'>;
  /** <summary>Finished star charts Activity has told of.</summary> */
  chartsTold?: Record<string, boolean>;
  /** <summary>The week each region's Dark sky site was last found, by region index.</summary> */
  darkFound?: Record<number, number>;
  /** <summary>The week each region's charts last went blank, by region index.</summary> */
  darkWiped?: Record<number, number>;
  /** <summary>Ore and minerals that can only be used, by good, under the Company region law.</summary> */
  bound?: Record<string, number>;
  /** <summary>Until when each newly charted market is free of NPC traders, by system id.</summary> */
  firstMarkets?: Record<string, number>;
  claims?: Claim[];
  /** <summary>Fractions of goods skills have added that do not make a whole unit yet, by good.</summary> */
  leftovers?: Record<string, number>;
  /** <summary>Units in HQ's stock that were bought there, for each good.</summary> */
  bought?: Record<string, number>;
  /** <summary>Systems a faction took over with warships the corporation supplied, by system id.</summary> */
  ground?: Record<string, string>;
  /** <summary>Builds in the skill trees, by path.</summary> */
  trees?: Partial<Record<FocusId, TreeBuild>>;
  /** <summary>The counts skill trees have already given experience for.</summary> */
  treeCounts?: Partial<Record<PathCounter, number>>;
}

/** <summary>A build in one path's skill tree and the experience that earns its points.</summary> */
export interface TreeBuild {
  /** <summary>The node the build starts from, or null before one is picked.</summary> */
  start: number | null;
  /** <summary>The nodes points are spent on, in the order they were taken.</summary> */
  nodes: readonly number[];
  /** <summary>Experience earned so far. It never goes down.</summary> */
  xp: number;
  /** <summary>How many points the player has been told of.</summary> */
  told?: number;
  /** <summary>The version of the tree's shape the nodes belong to. Left out by the first one.</summary> */
  shape?: number;
}
