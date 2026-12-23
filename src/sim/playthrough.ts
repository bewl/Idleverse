import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { GameState } from '@/types/game.types';
import { FOCUS_IDS, corpFocuses, type FocusId } from '@/game/focus/focus.config';
import { foundCorporation } from '@/game/focus/founding';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { finishedCharts } from '@/game/paths/charts';
import { CHARTER_BRANCHES, branchOpen, chartersOf, planPoints } from '@/game/paths/charters';
import { focusSlots } from '@/game/paths/focuses';
import { pathRank } from '@/game/paths/ranks';
import { computeNetWorth } from '@/game/selectors/hq';
import { selectLeads, type Lead } from '@/game/selectors/leads';
import { takenNodes, treeBuild, treePoints } from '@/game/tree/build';
import { treeNodes } from '@/game/tree/nodes';
import { routeTo } from '@/game/tree/route';
import { treeShape } from '@/game/tree/shape';
import type { SimWorld } from '@/sim/world';
import { useGameStore } from '@/stores/gameStore';
import { useMapOrders } from '@/ui/scene/galaxy/useMapOrders';

/** <summary>The moment a simulated corporation is founded when no other day is asked for.</summary> */
export const SIM_START = Date.UTC(2026, 11, 22, 8, 0, 0);

/** <summary>The founding moment some days later, which changes the contracts on offer and the market events.</summary> */
export function simStart(day = 0): number {
  return SIM_START + day * 86_400_000;
}

const CHECK_SECONDS = 300;
const RETRY_SECONDS = 1800;
const ORDERS_PER_CHECK = 6;

/** <summary>How a simulated player plays: one path, or every path as soon as a place for it opens.</summary> */
export type SimFocus = FocusId | 'all';

/** <summary>Everything needed to carry a playthrough on from a point in time.</summary> */
export interface SimCheckpoint {
  focus: SimFocus;
  /** <summary>Days after the usual start the corporation was founded. Left out for the usual start.</summary> */
  day?: number;
  hour: number;
  stepSeconds: number;
  randomState: number;
  tried: [string, number][];
  orders: Record<string, number>;
  worth: number;
  ranks: string;
  state: GameState;
}

/** <summary>What to simulate.</summary> */
export interface PlaythroughOptions {
  focus: SimFocus;
  /** <summary>The hours after founding to report at. The last one ends the playthrough.</summary> */
  marks: readonly number[];
  /** <summary>Game seconds per tick. It must divide five minutes.</summary> */
  stepSeconds: number;
  /** <summary>Days after the usual start to found the corporation. Default 0. A carried-on playthrough keeps its own.</summary> */
  day?: number;
  /** <summary>The region of the focus's skill tree to start and build in, 0 to 5; of the Explorer tree when every path is played. Left out, no skill is taken.</summary> */
  tree?: number;
  /** <summary>Where to carry on from, instead of founding a corporation.</summary> */
  from?: SimCheckpoint;
}

function mapOrders(): ReturnType<typeof useMapOrders> {
  let orders: ReturnType<typeof useMapOrders> | undefined;
  const Probe = () => {
    orders = useMapOrders();
    return null;
  };
  renderToStaticMarkup(createElement(Probe));
  return orders!;
}

const game = () => useGameStore.getState();

function spendCharterPoints(): boolean {
  let done = false;
  for (const charter of chartersOf(game().state)) {
    const plan = structuredClone((charter.next ?? charter).plan);
    for (let left = charter.points - planPoints(plan); left > 0; left--) {
      const branch = CHARTER_BRANCHES.find(entry => branchOpen(game().state, entry.id) && plan.steps[entry.id] < 5);
      if (branch) plan.steps[branch.id]++;
    }
    done = game().setCharterPlan(charter.regionIndex, plan);
  }
  return done;
}

function spendSkillPoints(path: FocusId, region: number): void {
  const nodes = treeNodes(path);
  const shape = treeShape(path);
  if (treeBuild(game().state, path).start === null) game().startSkillTree(path, shape.starts[region]);
  for (let build = treeBuild(game().state, path); treePoints(build).left > 0; build = treeBuild(game().state, path)) {
    const taken = takenNodes(build);
    const routes = nodes.filter(node => node.region === region && node.kind === 'notable' && !taken.has(node.id)).map(node => ({ id: node.id, cost: routeTo(shape, taken, node.id).length }));
    const next = routes.sort((a, b) => a.cost - b.cost || a.id - b.id)[0];
    if (!next || next.cost > treePoints(build).left || !game().takeSkill(path, next.id)) return;
  }
}

function decideInPaths(lead: Lead): boolean | null {
  if (lead.order.type !== 'openPaths') return null;
  if (lead.order.tab === 'survey') {
    const chart = finishedCharts(game().state).find(entry => entry.fate === null);
    return chart ? game().settleChart(chart.key, 'sold') : null;
  }
  if (lead.order.tab === 'designs') return game().createDesign('Boxer', 'hauler', ['holds', 'drive']);
  if (lead.order.tab === 'charters') return spendCharterPoints();
  return null;
}

function followOpenPlace(): void {
  const { state } = game();
  const followed = corpFocuses(state.corp);
  if (followed.length >= focusSlots(state)) return;
  const next = (['mercenary', 'industrialist', 'explorer', 'trader'] as const).find(focus => !followed.includes(focus));
  if (next) game().toggleCorpFocus(next);
}

/**
 * <summary>Plays the game by itself: checks Next moves every five minutes, day and night, and follows up to six suggestions each time. The clock and random source must be taken over first, so the same options always give the same result.</summary>
 * <param name="world">The clock and random source the playthrough runs on.</param>
 * <param name="options">What to simulate.</param>
 * <param name="onMark">Called with a checkpoint at each hour asked for.</param>
 */
export function playthrough(world: SimWorld, options: PlaythroughOptions, onMark: (checkpoint: SimCheckpoint) => void): void {
  const { focus, stepSeconds, from } = options;
  const day = from ? from.day : options.day;
  if (CHECK_SECONDS % stepSeconds !== 0) throw new Error(`A step of ${stepSeconds} s does not divide ${CHECK_SECONDS} s.`);
  useGameStore.setState({ state: from ? from.state : foundCorporation({ name: 'Test', motto: '', focus: focus === 'all' ? 'trader' : focus }) });
  const run = mapOrders();
  const systems = generateGalaxy(game().state.galaxy.seed);
  const tried = new Map(from?.tried);
  const orders: Record<string, number> = { ...from?.orders };
  const marks = new Set(options.marks.map(hour => hour * 3600));
  const start = (from?.hour ?? 0) * 3600;
  const end = Math.max(...marks);

  for (let time = start; time <= end; time += stepSeconds) {
    if (marks.has(time) && time > start) {
      const { state } = game();
      onMark({
        focus, ...(day ? { day } : {}), hour: time / 3600, stepSeconds, randomState: world.randomState(), tried: [...tried], orders: { ...orders },
        worth: Math.round(computeNetWorth(state)), ranks: FOCUS_IDS.map(id => pathRank(state, id)).join(''), state,
      });
      if (time === end) return;
    }
    if (time % CHECK_SECONDS === 0) {
      if (focus === 'all') followOpenPlace();
      if (options.tree !== undefined) spendSkillPoints(focus === 'all' ? 'explorer' : focus, options.tree);
      for (const [id, at] of tried) if (time - at > RETRY_SECONDS) tried.delete(id);
      for (let given = 0; given < ORDERS_PER_CHECK; given++) {
        const lead = selectLeads(game().state, systems, new Set(tried.keys())).find(entry => !entry.otherFocus);
        if (!lead) break;
        tried.set(lead.id, time);
        const outcome = run(lead.order, lead.fleetName);
        const ok = decideInPaths(lead) ?? outcome.ok;
        const key = lead.order.type + (ok ? '' : ' failed');
        orders[key] = (orders[key] ?? 0) + 1;
      }
    }
    world.setNow(simStart(day) + (time + stepSeconds) * 1000);
    game().tick(stepSeconds);
  }
}
