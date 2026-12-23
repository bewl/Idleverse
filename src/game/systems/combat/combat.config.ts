import type { FactionId } from '@/types/faction.types';
import type { NpcLootEntry } from '@/types/combat.types';

// ─── Per-faction, per-security NPC config ──────────────────────────────────

export interface NpcFactionSecurityConfig {
  factionId: FactionId;
  groupNames: string[];
  strengthRange: [number, number];
  bountyMultiplier: number;
  lootTable: NpcLootEntry[];
}

export const NPC_FACTION_CONFIGS_BY_SECURITY: Record<
  'lowsec' | 'nullsec',
  NpcFactionSecurityConfig[]
> = {
  lowsec: [
    {
      factionId: 'syndicate',
      groupNames: [
        'Blackglass Cutter Crew',
        'Blackglass Raiders',
        'Cartel Skiff Pack',
        'Shardline Smugglers',
      ],
      strengthRange: [25, 140],
      bountyMultiplier: 200,
      lootTable: [
        { resourceId: 'ferrite',        chance: 0.70, minQty: 50,  maxQty: 200 },
        { resourceId: 'silite',         chance: 0.50, minQty: 30,  maxQty: 100 },
        { resourceId: 'hull-plate',     chance: 0.40, minQty: 1,   maxQty: 4   },
        { resourceId: 'condenser-coil', chance: 0.30, minQty: 1,   maxQty: 3   },
        { resourceId: 'shield-emitter', chance: 0.20, minQty: 1,   maxQty: 2   },
      ],
    },
    {
      factionId: 'veldris',
      groupNames: [
        'Veldris Renegades',
        'Commission Deserters',
        'Rogue Tariff Wing',
        'Ashlane Marauders',
      ],
      strengthRange: [30, 160],
      bountyMultiplier: 230,
      lootTable: [
        { resourceId: 'ferrite',        chance: 0.60, minQty: 60,  maxQty: 220 },
        { resourceId: 'vexirite',       chance: 0.40, minQty: 20,  maxQty: 80  },
        { resourceId: 'hull-plate',     chance: 0.35, minQty: 1,   maxQty: 3   },
        { resourceId: 'thruster-node',  chance: 0.25, minQty: 1,   maxQty: 2   },
        { resourceId: 'sensor-cluster', chance: 0.20, minQty: 1,   maxQty: 2   },
      ],
    },
  ],
  nullsec: [
    {
      factionId: 'syndicate',
      groupNames: [
        'Blackglass Strike Wing',
        'Cartel Heavy Assault',
        'Blackglass War Pack',
        'Cartel Enforcer Group',
      ],
      strengthRange: [120, 450],
      bountyMultiplier: 300,
      lootTable: [
        { resourceId: 'vexirite',       chance: 0.70, minQty: 80,  maxQty: 300 },
        { resourceId: 'isorium',        chance: 0.50, minQty: 40,  maxQty: 150 },
        { resourceId: 'hull-plate',     chance: 0.50, minQty: 2,   maxQty: 6   },
        { resourceId: 'shield-emitter', chance: 0.40, minQty: 2,   maxQty: 5   },
        { resourceId: 'sensor-cluster', chance: 0.35, minQty: 1,   maxQty: 4   },
        { resourceId: 'thruster-node',  chance: 0.30, minQty: 2,   maxQty: 4   },
      ],
    },
    {
      factionId: 'veldris',
      groupNames: [
        'Veldris Apex Raiders',
        'Commission Renegade Battlegroup',
        'Crimson Ledger Wing',
        'Veldris Iron Column',
      ],
      strengthRange: [140, 500],
      bountyMultiplier: 350,
      lootTable: [
        { resourceId: 'vexirite',       chance: 0.65, minQty: 100, maxQty: 350 },
        { resourceId: 'noxium',         chance: 0.50, minQty: 30,  maxQty: 120 },
        { resourceId: 'zyridium',       chance: 0.35, minQty: 10,  maxQty: 60  },
        { resourceId: 'hull-plate',     chance: 0.50, minQty: 3,   maxQty: 8   },
        { resourceId: 'shield-emitter', chance: 0.45, minQty: 2,   maxQty: 6   },
        { resourceId: 'condenser-coil', chance: 0.40, minQty: 2,   maxQty: 5   },
      ],
    },
  ],
};

/** [min, max] NPC group counts per security band. */
export const NPC_GROUP_COUNT_BY_SECURITY: Record<'lowsec' | 'nullsec', [number, number]> = {
  lowsec:  [1, 3],
  nullsec: [2, 5],
};

/** Minimum seconds between resolved combat engagements for a fleet. */
export const COMBAT_TICK_INTERVAL_SECONDS = 30;

/** <summary>How long a patrol regroups after a fight before it fights again or moves on, in game seconds.</summary> */
export const PATROL_REGROUP_SECONDS = 600;

/** Maximum entries retained in the fleet combat log. */
export const COMBAT_LOG_MAX_ENTRIES = 50;

/** Hours before a killed NPC group respawns [min, max]. */
export const NPC_RESPAWN_HOURS: [number, number] = [0.75, 2];

/** <summary>How much stronger than a hostile group a patrolling fleet must be before it engages; weaker fleets wait instead of fighting fights they would likely lose.</summary> */
export const PATROL_ENGAGE_RATIO = 1.15;

/** <summary>The chance, per live hostile group, that pirates in a low or null security system ambush a loaded trade fleet passing through.</summary> */
export const AMBUSH_CHANCE_PER_GROUP = 0.2;

/** <summary>The highest chance of an ambush in one system, however many groups live there.</summary> */
export const AMBUSH_CHANCE_CAP = 0.6;

/** <summary>The share of a trade fleet's remaining cargo pirates take when they win an ambush.</summary> */
export const AMBUSH_CARGO_LOSS = 0.25;

/** <summary>The name of the combat wing a fleet becomes when it joins another fleet to guard it.</summary> */
export const SECURITY_WING_NAME = 'Security Wing';

/** <summary>How often, in game seconds, pirates in a system may raid a fleet mining there. Each interval rolls the system's ambush chance once.</summary> */
export const MINING_RAID_INTERVAL_SECONDS = 3600;

/** <summary>The power that skews hostile strength toward the low end of its range, so most systems hold a group a small fleet can take on.</summary> */
export const NPC_STRENGTH_SKEW = 2;

/** <summary>What the third Pirate war step multiplies pirate strength by, taking the strongest from 500 to 900.</summary> */
export const WAR_STRENGTH_SCALE = 1.8;
