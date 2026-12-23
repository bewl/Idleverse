import { licenceStep } from '@/game/licences/licences.logic';
import type { GameState, TradeRoute } from '@/types/game.types';
import type { FactionId } from '@/types/faction.types';
import { getSystemById, systemDistance } from '@/game/galaxy/galaxy.gen';
import { lyToUnits } from '@/game/galaxy/route.logic';
import { eventRegions } from '@/game/paths/charter.rules';
import { creditOwed, creditTotal } from '@/game/paths/credit';
import { partnerPays, partnersOf } from '@/game/paths/partners';
import { holderOf } from '@/game/paths/places';
import { openContracts } from '@/game/paths/contract.rules';
import { fleetSecurityRating } from '@/game/systems/combat/combat.logic';
import { marketEventReliefUnits } from '@/game/systems/market/market.logic';
import { activeMarketEvents, marketEventIntensity } from '@/game/systems/market/marketEvents';
import { marketSize, marketTier } from '@/game/systems/market/marketStock';
import { hasSkillsTaken, treeValue } from '@/game/tree/effects';
import type { TreeKey } from '@/game/tree/keys';

/** <summary>Runs between systems at most this far apart count as short, in light-years.</summary> */
export const SHORT_RUN_LY = 30;

/** <summary>Runs between systems at least this far apart count as long, in light-years.</summary> */
export const LONG_RUN_LY = 35;

/** <summary>Goods with at least this base price count as costly.</summary> */
export const DEAR_GOOD_ISK = 50_000;

/** <summary>Runs a trade route must finish to count as steady.</summary> */
export const STEADY_RUNS = 50;

/** <summary>Standing a faction needs toward the corporation to count as friendly.</summary> */
export const FRIEND_STANDING = 100;

/** <summary>The share of all the credit the corporation has that it must owe for skills about debt.</summary> */
export const DEBT_SHARE = 0.25;

/** <summary>The most marks in the bank that earns interest.</summary> */
export const INTEREST_CAP = 20_000_000;

/** <summary>The share up to which skills raise a run's profit in full.</summary> */
export const FULL_RUN_SHARE = 0.5;

/** <summary>What each share beyond that still counts for.</summary> */
export const EASED_RUN_SHARE = 0.2;

const LEAST_RUN_SHARE = -0.9;

function easedShare(parts: readonly number[]): number {
  const gained = parts.reduce((sum, part) => sum + Math.max(0, part), 0);
  const lost = parts.reduce((sum, part) => sum + Math.min(0, part), 0);
  return Math.max(LEAST_RUN_SHARE, Math.min(gained, FULL_RUN_SHARE) + Math.max(0, gained - FULL_RUN_SHARE) * EASED_RUN_SHARE + lost);
}

const DAY_MS = 86_400_000;

/** <summary>What a run carries and between which systems.</summary> */
export type RunEnds = Pick<TradeRoute, 'resourceId' | 'fromSystemId' | 'toSystemId'>;

/** <summary>What skills multiply a market's depth by.</summary> */
export function traderDepth(state: GameState, systemId: string): number {
  const small = treeValue(state, 'depthSmall');
  return Math.max(0.1, 1 + treeValue(state, 'depth') + (small !== 0 && !sellsAtHub(state, systemId) ? small : 0));
}

function sellsAtHub(state: GameState, systemId: string): boolean {
  return marketTier(marketSize(state.galaxy.seed, systemId)) === 'hub';
}

/** <summary>The most trade routes at once, supply deliveries not counted: one for each step of the Trade routes licence, with those from skills.</summary> */
export function routeSlots(state: GameState): number {
  const step = licenceStep(state, 'trade-routes');
  return step === 0 ? 0 : Math.max(1, step + treeValue(state, 'slots'));
}

/** <summary>What pirates are expected to cost a run, as a share of what its cargo cost, after what skills pay back.</summary> */
export function costOfLoss(state: GameState, lossShare: number): number {
  return lossShare * (1 - treeValue(state, 'insured'));
}

function easesEvent(state: GameState): (run: RunEnds) => boolean {
  const events = activeMarketEvents(state.galaxy.seed, state.lastUpdatedAt, state.corp.foundedAt, eventRegions(state))
    .filter(event => marketEventIntensity(event, state.lastUpdatedAt, state.galaxy.eventRelief?.[event.id]) > 0 && !state.galaxy.eventRelief?.[event.id]?.relievedAt);
  return run => events.some(event => ([[run.fromSystemId, -1], [run.toSystemId, 1]] as const).some(([id, units]) => {
    const { x, y } = getSystemById(state.galaxy.seed, id);
    return marketEventReliefUnits(event, run.resourceId, x, y, units) > 0;
  }));
}

const nothing = () => 0;
const rememberedBonuses = new WeakMap<GameState, Map<string | null, (run: RunEnds) => number>>();

/**
 * <summary>What skills add to the profit of a fleet's trade runs that sell on a market. What they add together counts in full up to a share and less beyond it; what they take always counts in full. Deliveries for a contract, goods kept at HQ and loads put into post storage get nothing.</summary>
 * <param name="state">The game state.</param>
 * <param name="fleetId">The fleet that flies, or null when none is chosen yet. One without a trade route counts as flying one more.</param>
 * <returns>A function that gives the share added for a run; negative when skills take from it.</returns>
 */
export function runBonuses(state: GameState, fleetId: string | null): (run: RunEnds) => number {
  if (!hasSkillsTaken(state)) return nothing;
  let known = rememberedBonuses.get(state);
  if (!known) rememberedBonuses.set(state, known = new Map());
  let bonusOf = known.get(fleetId);
  if (!bonusOf) known.set(fleetId, bonusOf = bonusesOf(state, fleetId));
  return bonusOf;
}

function bonusesOf(state: GameState, fleetId: string | null): (run: RunEnds) => number {
  const value = (key: TreeKey) => treeValue(state, key);
  const { seed } = state.galaxy;
  const routes = (state.systems.fleet.tradeRoutes ?? []).filter(route => !route.contractId);
  const own = routes.find(route => route.fleetId === fleetId);
  const running = routes.filter(route => route.enabled && route !== own).length + 1;
  const always = [
    value('runPay'),
    -value('runCut'),
    value('runMany') * Math.min(5, running - 1),
    running <= 2 ? value('runFew') : 0,
    own && own.totalRunsCompleted >= STEADY_RUNS ? value('runSteady') : 0,
    value('runGuard') !== 0 && fleetId && fleetSecurityRating(state, fleetId) > 0 ? value('runGuard') : 0,
    value('runLoan') !== 0 && creditOwed(state) > 0 && creditOwed(state) >= creditTotal(state) * DEBT_SHARE ? value('runLoan') : 0,
    value('runSupply') * Math.min(6, openContracts(state).filter(contract => contract.kind === 'supply').length),
    value('runPartner') * partnersOf(state).filter(partnerPays).length,
  ];
  const eases = value('runEvent') !== 0 ? easesEvent(state) : null;
  const [short, long, risky, hub, small, dear, friend, fame] = (['runShort', 'runLong', 'runRisky', 'runHub', 'runSmall', 'runDear', 'runFriend', 'runFame'] as const).map(value);
  return run => {
    const from = getSystemById(seed, run.fromSystemId);
    const to = getSystemById(seed, run.toSystemId);
    const parts = [...always];
    if (short !== 0 || long !== 0) {
      const distance = systemDistance(from, to);
      parts.push(distance <= lyToUnits(SHORT_RUN_LY) ? short : distance >= lyToUnits(LONG_RUN_LY) ? long : 0);
    }
    if (from.security !== 'highsec' || to.security !== 'highsec') parts.push(risky);
    if (hub !== 0 && sellsAtHub(state, to.id)) parts.push(hub);
    if (small !== 0 && (!sellsAtHub(state, from.id) || !sellsAtHub(state, to.id))) parts.push(small);
    if ((state.systems.market.prices[run.resourceId] ?? 0) >= DEAR_GOOD_ISK) parts.push(dear);
    if (friend !== 0 || fame !== 0) {
      const holder = holderOf(state, to) as FactionId | null;
      const standing = holder ? state.systems.factions.rep[holder] ?? 0 : 0;
      parts.push(standing >= FRIEND_STANDING ? friend : 0, fame * Math.max(0, Math.min(10, standing / 100)));
    }
    if (eases?.(run)) parts.push(value('runEvent'));
    return easedShare(parts);
  };
}

/** <summary>No run of the corporation's gets a larger share from skills than this.</summary> */
export function mostRunBonus(state: GameState): number {
  const value = (key: TreeKey, times = 1) => Math.max(0, treeValue(state, key) * times);
  const anywhere = (['runPay', 'runRisky', 'runHub', 'runSmall', 'runDear', 'runEvent', 'runGuard', 'runFew', 'runSteady', 'runFriend', 'runLoan'] as const).map(key => value(key));
  return easedShare([...anywhere, Math.max(value('runShort'), value('runLong')), value('runMany', 5), value('runFame', 10), value('runSupply', 6), value('runPartner', partnersOf(state).length), -treeValue(state, 'runCut')]);
}

/**
 * <summary>The marks skills add to one run of a trade route, or take from it.</summary>
 * <param name="revenue">What the market paid for its cargo.</param>
 * <param name="cost">What that cargo cost.</param>
 * <returns>Whole marks; 0 for a run without a profit.</returns>
 */
export function runExtra(state: GameState, route: TradeRoute, revenue: number, cost: number): number {
  return revenue <= cost || (route.mode ?? 'trade') === 'import' ? 0 : Math.round((revenue - cost) * runBonuses(state, route.fleetId)(route));
}

/** <summary>What the bank pays in interest over a stretch of time.</summary> */
export function interestOver(state: GameState, ms: number): number {
  return Math.max(0, Math.min(INTEREST_CAP, state.resources.credits ?? 0)) * treeValue(state, 'interest') * Math.max(0, ms) / DAY_MS;
}
