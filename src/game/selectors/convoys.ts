import type { GameState } from '@/types/game.types';
import type { StarSystem } from '@/types/galaxy.types';
import { chartedName, isCharted } from '@/game/galaxy/charted';
import { RESOURCE_REGISTRY } from '@/game/resources/resourceRegistry';
import { npcCorpColor } from '@/game/selectors/npcCorps';
import { npcCorpLabel } from '@/game/systems/corporations/npcCorps';
import { npcConvoyLoad, npcLaneFlow, npcLanesAt, routeMeetsLane, type NpcLane, type NpcLaneKind } from '@/game/systems/market/npcTrade';

/** <summary>An NPC route as the map draws it: who flies it, a line whose weight follows what it carries, and its convoys.</summary> */
export interface NpcLaneLine {
  id: string;
  kind: NpcLaneKind;
  corpId: string;
  /** <summary>What the player may call the owner, and the colour it is drawn in.</summary> */
  corpLabel: string;
  color: string;
  fromId: string;
  toId: string;
  /** <summary>Whether the player has charted each end. An uncharted end is never named, and only the charted part of the route is drawn.</summary> */
  fromCharted: boolean;
  toCharted: boolean;
  toName: string;
  good: string;
  goodName: string;
  flowPerHour: number;
  iskPerHour: number;
  /** <summary>Units one convoy carries.</summary> */
  load: number;
  /** <summary>Whether one of the player's running routes trades the same good on these markets.</summary> */
  shared: boolean;
  /** <summary>How heavy to draw the line, from 0 for the lightest traffic to 1 for the heaviest.</summary> */
  weight: number;
  legMs: number;
  /** <summary>Where each convoy is in its round trip at time zero, from 0 to 1.</summary> */
  offsets: number[];
}

/** <summary>Where a convoy is at a moment: the system it left, the one it is flying to, how far along it is, and whether it is carrying goods or flying back empty.</summary> */
export interface ConvoyPosition {
  fromId: string;
  toId: string;
  progress: number;
  laden: boolean;
}

/** <summary>A laden convoy picked to be shown on the map.</summary> */
export interface ShownConvoy {
  key: string;
  line: NpcLaneLine;
  progress: number;
}

/** <summary>How many convoys fly on the map when nothing is hovered, selected or filtered.</summary> */
export const AMBIENT_CONVOYS = 12;

/** <summary>The share of a route that is drawn, from its charted end, when its other end is uncharted.</summary> */
export const NPC_STUB_SHARE = 0.4;

const LIGHT_ISK = 30_000;
const HEAVY_ISK = 3_000_000;
const NEAR_LY = 25;
const KEEP_BONUS = 1.6;
const END_FADE = 0.08;
const STUB_FADE = 0.15;

function lineOf(state: GameState, lane: NpcLane, systems: ReadonlyMap<string, StarSystem>): NpcLaneLine {
  const flowPerHour = npcLaneFlow(state, lane);
  const iskPerHour = flowPerHour * (state.systems.market.prices[lane.good] ?? 0);
  const weight = Math.log(Math.max(1, iskPerHour / LIGHT_ISK)) / Math.log(HEAVY_ISK / LIGHT_ISK);
  const to = systems.get(lane.toId);
  return {
    id: lane.id,
    kind: lane.kind,
    corpId: lane.corpId,
    corpLabel: npcCorpLabel(state, lane.corpId),
    color: npcCorpColor(state, lane.corpId),
    fromId: lane.fromId,
    toId: lane.toId,
    fromCharted: isCharted(state.galaxy, lane.fromId),
    toCharted: isCharted(state.galaxy, lane.toId),
    toName: to ? chartedName(state.galaxy, to) : '',
    good: lane.good,
    goodName: RESOURCE_REGISTRY[lane.good]?.name ?? lane.good,
    flowPerHour,
    iskPerHour,
    load: npcConvoyLoad(lane, flowPerHour),
    shared: (state.systems.fleet.tradeRoutes ?? []).some(route => route.enabled && routeMeetsLane(route, lane)),
    weight: Math.max(0, Math.min(1, weight)),
    legMs: lane.legMs,
    offsets: Array.from({ length: lane.convoys }, (_, index) => (lane.offset + index / lane.convoys) % 1),
  };
}

/** <summary>The NPC routes the player can see: those that load or unload in a charted system and are running now, worth most an hour first.</summary> */
export function npcLaneLines(state: GameState, systems: readonly StarSystem[]): NpcLaneLine[] {
  const byId = new Map(systems.map(system => [system.id, system]));
  const lines = new Map<string, NpcLaneLine>();
  for (const systemId of new Set([...Object.keys(state.galaxy.visitedSystems ?? {}), state.galaxy.currentSystemId])) {
    if (!isCharted(state.galaxy, systemId)) continue;
    for (const lane of npcLanesAt(state, systemId)) {
      if (!lines.has(lane.id) && npcLaneFlow(state, lane) >= 0.5) lines.set(lane.id, lineOf(state, lane, byId));
    }
  }
  return [...lines.values()].sort((a, b) => b.iskPerHour - a.iskPerHour);
}

/** <summary>The NPC routes that load or unload in one system and are running now, worth most an hour first. None when the system is uncharted.</summary> */
export function npcLaneLinesAt(state: GameState, systems: readonly StarSystem[], systemId: string): NpcLaneLine[] {
  if (!isCharted(state.galaxy, systemId)) return [];
  const byId = new Map(systems.map(system => [system.id, system]));
  return npcLanesAt(state, systemId)
    .filter(lane => npcLaneFlow(state, lane) >= 0.5)
    .map(lane => lineOf(state, lane, byId))
    .sort((a, b) => b.iskPerHour - a.iskPerHour);
}

/** <summary>Where one convoy of a route is at a real-time moment: laden on the way out, empty on the way back.</summary> */
export function convoyPosition(line: Pick<NpcLaneLine, 'fromId' | 'toId' | 'legMs'>, offset: number, nowMs: number): ConvoyPosition {
  const trips = nowMs / (2 * line.legMs) + offset;
  const phase = trips - Math.floor(trips);
  return phase < 0.5
    ? { fromId: line.fromId, toId: line.toId, progress: phase * 2, laden: true }
    : { fromId: line.toId, toId: line.fromId, progress: phase * 2 - 1, laden: false };
}

/** <summary>How clearly a laden convoy shows at a point of its route, from 0 to 1: it fades in after loading and out before unloading, and is gone past the charted part when one end is uncharted.</summary> */
export function convoyFade(line: Pick<NpcLaneLine, 'fromCharted' | 'toCharted'>, progress: number): number {
  const start = line.fromCharted ? progress / END_FADE : (progress - (1 - NPC_STUB_SHARE)) / STUB_FADE;
  const end = line.toCharted ? (1 - progress) / END_FADE : (NPC_STUB_SHARE - progress) / STUB_FADE;
  return Math.max(0, Math.min(1, start, end));
}

/** <summary>The laden convoys of a route that are in its charted part now.</summary> */
export function ladenConvoys(line: NpcLaneLine, nowMs: number): ShownConvoy[] {
  return line.offsets.flatMap((offset, index) => {
    const at = convoyPosition(line, offset, nowMs);
    return at.laden && convoyFade(line, at.progress) > 0 ? [{ key: `${line.id}#${index}`, line, progress: at.progress }] : [];
  });
}

/**
 * <summary>The few laden convoys that keep the map alive when no route is asked for: at most one a route, favouring rich routes near where the player is looking.</summary>
 * <param name="distanceLy">How far a route is from the middle of the view, in light years.</param>
 * <param name="shown">Keys of the convoys shown now, which are kept in preference to swapping them.</param>
 */
export function ambientConvoys(lines: readonly NpcLaneLine[], distanceLy: (line: NpcLaneLine) => number, nowMs: number, shown: ReadonlySet<string>, limit: number = AMBIENT_CONVOYS): ShownConvoy[] {
  return lines
    .flatMap(line => {
      const convoys = ladenConvoys(line, nowMs);
      const convoy = convoys.find(candidate => shown.has(candidate.key)) ?? convoys[0];
      if (!convoy) return [];
      const score = (0.3 + line.weight) / (1 + distanceLy(line) / NEAR_LY) * (shown.has(convoy.key) ? KEEP_BONUS : 1);
      return [{ convoy, score }];
    })
    .sort((a, b) => b.score - a.score || (a.convoy.key < b.convoy.key ? -1 : 1))
    .slice(0, limit)
    .map(entry => entry.convoy);
}
