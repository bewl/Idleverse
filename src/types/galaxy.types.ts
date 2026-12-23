import type { FactionId } from './faction.types';
import type { Anomaly } from './game.types';

// ─── Galaxy / Travel types ─────────────────────────────────────────────────

export type StarType =
  | 'O' | 'B' | 'A' | 'F' | 'G' | 'K' | 'M'
  | 'neutron' | 'white-dwarf' | 'black-hole';

export type SystemSecurity = 'highsec' | 'lowsec' | 'nullsec';

export type BodyType =
  | 'rocky' | 'barren' | 'gas-giant' | 'ice-giant'
  | 'asteroid-belt' | 'moon' | 'water-world' | 'lava-world';

// ─── Celestial body ────────────────────────────────────────────────────────

export interface CelestialBody {
  /** Unique within the system, e.g. 'planet-1', 'belt-2'. */
  id: string;
  name: string;
  type: BodyType;
  /** Visual display radius in arbitrary units. */
  size: number;
  /** CSS color string for rendering. */
  color: string;
  /** Orbit radius — relative distance from star (for orrery display). */
  orbitRadius: number;
  /** Seconds for one full orbit (for CSS animation). */
  orbitPeriod: number;
  /** Ore belt IDs available in this body (only for asteroid-belt bodies). */
  beltIds: string[];
  /**
   * Per-belt richness multiplier (1.0 = nominal, >1 = richer, <1 = depleted).
   * Key matches beltId in beltIds.
   */
  richness: Record<string, number>;
}

// ─── Star system ───────────────────────────────────────────────────────────

export interface StarSystem {
  id: string;
  name: string;
  x: number;             // galaxy map coordinate [0, 1]
  y: number;             // galaxy map coordinate [0, 1]
  z: number;             // galactic elevation coordinate [0, 1] (0.5 = galactic plane)
  starType: StarType;
  security: SystemSecurity;
  /** CSS color for the star dot on galaxy map. */
  starColor: string;
  /** Star visual radius. */
  starSize: number;
  bodies: CelestialBody[];
  /** True if the player has visited this system at least once. */
  visited: boolean;
  /** True if the player has scanned the full system (all bodies revealed). */
  fullyScanned: boolean;
  /** ID of the NPC station in this system, or null if none. */
  stationId: string | null;
  /** Which faction controls / claims this system. null = unclaimed/disputed. */
  factionId: FactionId | null;
  /** Human-readable region name (e.g. "Authority Space", "Null Fringe"). */
  regionName: string;
  /** <summary>The index of the region the system belongs to, in the galaxy layout's region list.</summary> */
  regionIndex: number;
  /** <summary>The index of the constellation the system belongs to, or -1 for none.</summary> */
  constellationIndex: number;
  /** <summary>Neighbouring regions whose border with this system's region is not open. Jumps into them need a crossing.</summary> */
  restrictedBorders: readonly number[];
  /** <summary>Ids of systems across a restricted border that this system may still jump to.</summary> */
  crossings: readonly string[];
}

// ─── Galactic Sector ─────────────────────────────────────────────────────────

/** One cell of the galaxy's 8×8 navigational grid. Computed from system list — never stored. */
export interface GalacticSector {
  /** Unique key, e.g. 'sec-3-5' */
  id: string;
  /** Grid column [0, SECTOR_GRID_SIZE-1] */
  gridX: number;
  /** Grid row [0, SECTOR_GRID_SIZE-1] */
  gridY: number;
  /** IDs of star systems in this sector */
  systemIds: string[];
  systemCount: number;
  nullSecCount: number;
  lowSecCount: number;
  /** Total asteroid belt bodies across all systems in the sector */
  beltCount: number;
  /** True if any system contains rare Dark space ores */
  hasNullOres: boolean;
  /** Human-readable region name for the dominant territory in this sector. */
  regionName: string;
  /** Faction with the most systems in this sector, or null if evenly split. */
  dominantFactionId: FactionId | null;
}

// ─── Travel / Warp ─────────────────────────────────────────────────────────

export interface WarpState {
  fromSystemId: string;
  toSystemId: string;
  /** Unix-ms timestamp when warp started. */
  startedAt: number;
  /** Total warp duration in seconds. */
  durationSeconds: number;
  /** Progress 0–1 (derived on read, not stored as computed). */
  progress: number;
}

// ─── Galaxy meta ──────────────────────────────────────────────────────────

/** <summary>A market's stock as recorded at its last trade.</summary> */
export interface MarketStockEntry {
  /** Units on hand right after the trade. */
  units: number;
  /** Game time of the trade, in ms. */
  at: number;
  /** The stock the market was settling at when the trade was made. The trade is remembered as its distance from this, so market events and industry still move the stock afterwards. */
  target?: number;
}

/** <summary>The player's progress on relieving one event: units delivered (or bought out of a glut), weighted by how close to the centre they were traded, against what it takes.</summary> */
export interface MarketEventRelief {
  units: number;
  needed: number;
  /** <summary>What the units needed are worth at base prices, for the reward.</summary> */
  neededValue: number;
  /** <summary>When the event is scheduled to end, so old records can be dropped.</summary> */
  endMs: number;
  /** <summary>When the player's trades covered what it takes, or null while they have not.</summary> */
  relievedAt: number | null;
  /** <summary>Whether the reward has been paid.</summary> */
  credited: boolean;
}

/** <summary>How far the player's trades have cut back one NPC trade route.</summary> */
export interface NpcLaneRecord {
  /** <summary>The share of its full size the route still runs at, from 0 (left) to 1.</summary> */
  share: number;
  /** <summary>When the player's trades last pressed on it, in ms of game time.</summary> */
  pressedAt: number;
}

/** <summary>What is saved about one NPC corporation: how it is doing and how well the player knows it. Who it is and its traits come from the seed.</summary> */
export interface NpcCorpRecord {
  /** <summary>The share of its possible routes it runs now.</summary> */
  level: number;
  /** <summary>What its routes usually earn, a slow average its size is judged against.</summary> */
  usual: number;
  /** <summary>The player's contact with it. It is identified once this is full.</summary> */
  contact: number;
  /** <summary>When a purchase or sale by hand last counted as contact, in ms.</summary> */
  tradedAt?: number;
  /** <summary>When it was identified, in ms.</summary> */
  knownSince?: number;
  /** <summary>How many routes it ran when Activity last told of its growth.</summary> */
  toldRoutes?: number;
  /** <summary>Its trade over time, oldest first: when, marks per hour, and routes running.</summary> */
  history: Array<[number, number, number]>;
}

export interface GalaxyState {
  /** Global seed — all procedural content derives from this. */
  seed: number;
  /** ID of the current system the player is in. */
  currentSystemId: string;
  /** Active warp transit, or null when docked/stationary. */
  warp: WarpState | null;
  /** Per-system visited/scanned flags (not the full system data — that's derived). */
  visitedSystems: Record<string, boolean>;
  scannedSystems: Record<string, boolean>;
  /** Per-system, per-belt richness overrides (depleted from mining). Stored so
   *  planets being mined hold depletion state between sessions. */
  beltRichnessOverride: Record<string, Record<string, number>>;
  /** Per-NPC-group dead state. Entry present = group is dead until respawnAt (ms). */
  npcGroupStates: Record<string, { respawnAt: number }>;
  /**
   * Per-system, per-resource market stock recorded at the last trade.
   * Missing entry = the market holds its normal stock.
   */
  marketStock: Record<string, Record<string, MarketStockEntry>>;
  /**
   * Per-system anomaly lists. Populated lazily on first scan.
   * Key = systemId, value = array of Anomaly objects.
   */
  anomalies: Record<string, Anomaly[]>;
  /** <summary>The signal cycle each system's sites were last rolled in. A system rolled in an older cycle gets new signals when next scanned.</summary> */
  signalCycles?: Record<string, number>;
  /** <summary>The player's progress on relieving market events, keyed by event id. Missing means none yet.</summary> */
  eventRelief?: Record<string, MarketEventRelief>;
  /** <summary>NPC trade routes the player's trades have cut back, keyed by route id. A route that is missing runs at its full size.</summary> */
  npcLanes?: Record<string, NpcLaneRecord>;
  /** <summary>NPC corporations by id. A corporation that is missing is still at its starting size and unknown to the player.</summary> */
  npcCorps?: Record<string, NpcCorpRecord>;
}
