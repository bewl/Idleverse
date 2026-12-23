import type { FactionId } from './faction.types';

// ─── Combat orders ─────────────────────────────────────────────────────────

export type CombatOrderType = 'patrol' | 'raid' | 'assault';

export interface CombatOrder {
  type: CombatOrderType;
  /** <summary>Raid: the targeted group or named leader. Assault: the stronghold.</summary> */
  targetGroupId?: string;
  /** Timestamp (ms) of last resolved combat engagement. Throttles combat ticks. */
  lastCombatAt: number;
  /** <summary>Patrol only: the system the fleet was sent to. Once a system is clear, the fleet looks for its next fight within a few jumps of here. Missing on patrols ordered before they could move on, which stay put.</summary> */
  anchorSystemId?: string;
  /** <summary>Assault only: true while the fleet has pulled back to repair.</summary> */
  resting?: boolean;
}

// ─── NPC Groups ────────────────────────────────────────────────────────────

export interface NpcLootEntry {
  resourceId: string;
  /** Drop probability 0–1. */
  chance: number;
  minQty: number;
  maxQty: number;
}

export interface NpcGroupDef {
  id: string;
  systemId: string;
  name: string;
  factionId: FactionId;
  rewardSourceId?: string;
  /** Effective combat strength. Fleet must overcome this to win. */
  strength: number;
  /** marks bounty awarded on destruction. */
  bounty: number;
  lootTable: NpcLootEntry[];
}

// ─── Combat log ────────────────────────────────────────────────────────────

export interface CombatLogEntry {
  id: string;
  timestamp: number;
  fleetId: string;
  fleetName: string;
  systemId: string;
  systemName: string;
  npcName: string;
  victory: boolean;
  /** marks bounty credited to the player. 0 on defeat. */
  bountyEarned: number;
  /** Resources looted. Empty on defeat. */
  lootGained: Record<string, number>;
  /** Average hull damage % applied to fleet ships this engagement. */
  avgHullDamage: number;
  /** <summary>The strength of the group fought, for fights under a patrol or raid order.</summary> */
  strength?: number;
  /** <summary>Trade cargo pirates took in an ambush the fleet lost, when any.</summary> */
  cargoLost?: Record<string, number>;
}
