import { noteIsk } from '@/game/history/ledger';
import type { GameState } from '@/types/game.types';
import type { FactionId } from '@/types/faction.types';
import type { MarketEventRelief, SystemSecurity } from '@/types/galaxy.types';
import { getSystemById } from '@/game/galaxy/galaxy.gen';
import { adjustRep } from '@/game/systems/factions/faction.logic';
import { treeValue } from '@/game/tree/effects';
import { marketEventById, type MarketEventKind } from '@/game/systems/market/marketEvents';

/** <summary>The share of the relief's worth at base prices paid as a bonus for ending an event, on top of the high prices the trades already earned.</summary> */
export const MARKET_EVENT_RELIEF_BONUS_SHARE = 0.05;

/** <summary>How the bonus grows with the danger of the space the event was in.</summary> */
export const MARKET_EVENT_RELIEF_BONUS_BY_SECURITY: Record<SystemSecurity, number> = { highsec: 1, lowsec: 1.3, nullsec: 1.7 };

/** <summary>Standing gained with the faction holding an event's centre for ending it.</summary> */
export const MARKET_EVENT_RELIEF_STANDING: Record<SystemSecurity, number> = { highsec: 10, lowsec: 15, nullsec: 20 };

/** <summary>The reward paid for ending one market event.</summary> */
export interface MarketEventReliefCredit {
  eventId: string;
  kind: MarketEventKind;
  goods: readonly string[];
  centerSystemId: string;
  isk: number;
  /** <summary>The faction that gained standing, or null when the centre is unclaimed.</summary> */
  factionId: FactionId | null;
  standing: number;
}

/**
 * <summary>Pays the reward for every event the player has relieved and not yet been paid for, and drops relief records for events that have ended.</summary>
 * <returns>The state after paying, and what was paid.</returns>
 */
export function creditEventRelief(state: GameState): { state: GameState; credits: MarketEventReliefCredit[] } {
  const reliefs = state.galaxy.eventRelief;
  if (!reliefs) return { state, credits: [] };
  const nowMs = state.lastUpdatedAt;
  const credits: MarketEventReliefCredit[] = [];
  const kept: Record<string, MarketEventRelief> = {};
  let factions = state.systems.factions;
  let isk = 0;
  let changed = false;

  for (const [eventId, relief] of Object.entries(reliefs)) {
    let record = relief;
    if (record.relievedAt !== null && !record.credited) {
      const event = marketEventById(state.galaxy.seed, eventId);
      record = { ...record, credited: true };
      changed = true;
      if (event) {
        const centre = getSystemById(state.galaxy.seed, event.centerSystemId);
        const bonus = Math.round(record.neededValue * MARKET_EVENT_RELIEF_BONUS_SHARE * MARKET_EVENT_RELIEF_BONUS_BY_SECURITY[centre.security] * (1 + treeValue(state, 'reliefPay')));
        const factionId = (centre.factionId ?? null) as FactionId | null;
        const standing = factionId ? Math.round(MARKET_EVENT_RELIEF_STANDING[centre.security] * (1 + treeValue(state, 'reliefRep'))) : 0;
        if (factionId) factions = adjustRep(factions, factionId, standing);
        isk += bonus;
        credits.push({ eventId, kind: event.kind, goods: event.goods, centerSystemId: event.centerSystemId, isk: bonus, factionId, standing });
      }
    }
    if (record.endMs <= nowMs && (record.credited || record.relievedAt === null)) {
      changed = true;
      continue;
    }
    kept[eventId] = record;
  }

  if (!changed) return { state, credits };
  return {
    state: {
      ...noteIsk(state, 'trade', isk),
      resources: isk > 0 ? { ...state.resources, credits: (state.resources.credits ?? 0) + isk } : state.resources,
      systems: factions === state.systems.factions ? state.systems : { ...state.systems, factions },
      galaxy: { ...state.galaxy, eventRelief: kept },
    },
    credits,
  };
}
