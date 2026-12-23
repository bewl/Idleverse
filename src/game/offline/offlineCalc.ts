import type { GameState, OfflineSummary } from '@/types/game.types';
import { OFFLINE_CAP_SECONDS } from '@/game/balance/constants';
import { runTick } from '@/game/core/tickRunner';
import { tickNpcTrade, type NpcLaneNews } from '@/game/systems/market/npcTrade';
import { tickNpcCorps, type NpcCorpNews } from '@/game/systems/corporations/npcCorpLife';
import { appendNotificationEntries, npcCorpNewsEntries, npcNewsEntries, pathNewsEntries } from '@/game/notifications/notification.logic';
import type { PathNews } from '@/types/paths.types';
import { computeNetWorth } from '@/game/selectors/hq';

/** <summary>Simulates time away in one-minute steps with the live tick logic, up to the offline cap. NPC trade routes and corporations keep moving for the whole time away, and news about routes the player shares, corporations the player knows and the player's own paths is added to Activity.</summary> */
export function processOfflineProgress(
  state: GameState,
  nowMs: number,
): { newState: GameState; summary: OfflineSummary } {
  const elapsedRaw = (nowMs - state.lastUpdatedAt) / 1000;
  const wasCapped  = elapsedRaw > OFFLINE_CAP_SECONDS;
  const elapsed    = Math.min(elapsedRaw, OFFLINE_CAP_SECONDS);

  if (elapsed < 1) {
    return {
      newState: state,
      summary: {
        elapsedSeconds: 0,
        resourcesGained: {},
        completedManufacturing: {},
        wasCapped: false,
        oreHoldFilled: 0,
      },
    };
  }

  const resourcesBefore      = { ...state.resources };
  let currentState           = { ...state };
  const completedManufacturing: Record<string, number> = {};

  // Simulate in 60-second chunks to preserve queue and unlock logic
  let remaining = elapsed;
  const CHUNK   = 60;
  const npcNews: NpcLaneNews[] = [];
  const corpNews: NpcCorpNews[] = [];
  const pathNews: PathNews[] = [];
  while (remaining > 0) {
    const chunk  = Math.min(remaining, CHUNK);
    const result = runTick(currentState, chunk);
    for (const [id, qty] of Object.entries(result.completedManufacturing)) {
      completedManufacturing[id] = (completedManufacturing[id] ?? 0) + qty;
    }
    npcNews.push(...(result.npcNews ?? []));
    corpNews.push(...(result.npcCorpNews ?? []));
    pathNews.push(...(result.pathNews ?? []));
    currentState = result.newState;
    remaining   -= chunk;
  }
  if (wasCapped) {
    const rest = tickNpcTrade(currentState, nowMs);
    const corps = tickNpcCorps(currentState, rest.state, nowMs);
    currentState = corps.state;
    npcNews.push(...rest.news);
    corpNews.push(...corps.news);
  }
  if (npcNews.length + corpNews.length + pathNews.length > 0) {
    currentState = {
      ...currentState,
      notifications: { entries: appendNotificationEntries(currentState.notifications.entries, [...pathNewsEntries(pathNews).reverse(), ...npcCorpNewsEntries(currentState, corpNews), ...npcNewsEntries(currentState, npcNews)]) },
    };
  }

  const resourcesGained: Record<string, number> = {};
  for (const id of Object.keys(currentState.resources)) {
    const gained = (currentState.resources[id] ?? 0) - (resourcesBefore[id] ?? 0);
    if (gained > 0) resourcesGained[id] = gained;
  }

  return {
    newState: { ...currentState, lastUpdatedAt: nowMs },
    summary: {
      elapsedSeconds: elapsed,
      resourcesGained,
      completedManufacturing,
      wasCapped,
      oreHoldFilled: 0,
      netWorthBefore: computeNetWorth(state),
      creditsBefore: resourcesBefore.credits ?? 0,
    },
  };
}
