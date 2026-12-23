/** <summary>What marks was earned with, spent on or borrowed for. Cargo is what trade routes pay for goods, so trade less cargo is what trading earned.</summary> */
export type IskSource =
  | 'trade' | 'industry' | 'mining' | 'bounties' | 'exploration'
  | 'cargo' | 'goods' | 'couriers' | 'hiring' | 'wages' | 'posts' | 'charters' | 'expeditions' | 'licences' | 'fees'
  | 'borrowed' | 'repaid' | 'other';

/** <summary>What a payment belongs to, besides its source.</summary> */
export interface IskTags {
  fleetId?: string;
  routeId?: string;
  systemId?: string;
  resourceId?: string;
}

/** <summary>What the corporation was worth at one moment, by what it was held in.</summary> */
export interface WorthParts {
  cash: number;
  goods: number;
  ships: number;
  posts: number;
  loans: number;
}

/** <summary>One stretch of recorded time: the worth at its end, marks in and out by source, and amounts by fleet, route, ship, system, good and region.</summary> */
export interface HistoryBucket {
  /** <summary>When the stretch starts.</summary> */
  at: number;
  worth?: WorthParts;
  io: Partial<Record<IskSource, number>>;
  /** <summary>Amounts by key: f fleet marks, r route marks, y system marks, g goods sold in marks, o ore mined by fleet and good, s ore mined by ship, m units made, u units of ore refined, i influence by region, w seconds a fleet was at work or carried cargo, t seconds a fleet flew empty, n runs finished by route, v fights won by fleet, d fights lost by fleet, l seconds a factory line or the refinery had a job.</summary> */
  by?: Record<string, number>;
}

/** <summary>A finished run of a trade route.</summary> */
export interface RunRecord {
  id: string;
  routeId: string;
  route: string;
  fleetId: string;
  fleet: string;
  resourceId: string;
  fromSystemId: string;
  toSystemId: string;
  units: number;
  /** <summary>What the goods cost, or were worth at HQ when they came from stock.</summary> */
  cost: number;
  /** <summary>What the goods brought in; for goods kept, what buying them at HQ would have cost; null for goods stored at a post.</summary> */
  income: number | null;
  startedAt: number;
  endedAt: number;
  unitsLost: number;
  /** <summary>What the run did with its goods.</summary> */
  mode: 'trade' | 'export' | 'import' | 'store';
}

/** <summary>A fight on record.</summary> */
export interface FightRecord {
  id: string;
  at: number;
  fleetId: string;
  fleet: string;
  systemId: string;
  enemy: string;
  won: boolean;
  bounty: number;
  damage: number;
  /** <summary>Units of cargo pirates took.</summary> */
  unitsLost: number;
}

/** <summary>What an event is about.</summary> */
export type HistoryEventKind = 'rank' | 'licence' | 'research' | 'discovery' | 'raid' | 'post' | 'contract' | 'fight' | 'crew' | 'market';

/** <summary>Something that happened to the corporation.</summary> */
export interface HistoryEvent {
  id: string;
  at: number;
  kind: HistoryEventKind;
  tone: 'good' | 'plain' | 'bad';
  title: string;
  body?: string;
  systemId?: string;
  fleetId?: string;
}

/** <summary>The kinds of all-time best the game keeps.</summary> */
export type RecordId = 'bestRun' | 'worstRun' | 'bestDay' | 'bestBounty' | 'bestFind' | 'topWorth';

/** <summary>An all-time best: how much, when, and by whom.</summary> */
export interface RecordEntry {
  value: number;
  at: number;
  label?: string;
  fleetId?: string;
  routeId?: string;
}

/** <summary>Everything recorded about the corporation's past, saved with the game.</summary> */
export interface HistoryState {
  startedAt: number;
  /** <summary>The stretch being recorded now.</summary> */
  open: HistoryBucket;
  /** <summary>Five-minute stretches for the last day.</summary> */
  fine: HistoryBucket[];
  /** <summary>Hours for the last week and a day.</summary> */
  hours: HistoryBucket[];
  /** <summary>Days for as long as a year.</summary> */
  days: HistoryBucket[];
  runs: RunRecord[];
  fights: FightRecord[];
  events: HistoryEvent[];
  records: Partial<Record<RecordId, RecordEntry>>;
  /** <summary>Marks held when the open stretch began, to find marks that moved without a source.</summary> */
  openCash: number;
  /** <summary>When recording how fleets and factory lines spend their time began.</summary> */
  timedAt?: number;
  /** <summary>When HQ was last looked at.</summary> */
  seenAt?: number;
  /** <summary>Events and runs ever recorded, for their ids.</summary> */
  made: number;
}
