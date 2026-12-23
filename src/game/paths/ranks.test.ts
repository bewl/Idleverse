import { describe, expect, it } from 'vitest';
import type { GameState } from '@/types/game.types';
import { FOCUS_IDS, corpFocuses } from '@/game/focus/focus.config';
import { foundCorporation } from '@/game/focus/founding';
import { licencePrice } from '@/game/licences/licences.logic';
import { LICENCES } from '@/game/licences/licences.config';
import { focusSlots, withFocusToggled } from '@/game/paths/focuses';
import { RANK_STEPS, countPath, pathCount, pathRank, pathsOf, raisePath, rankOpens } from '@/game/paths/ranks';
import { CREDIT_SHARE, LATE_FEE, LOAN_TERMS, creditLeft, repayLoan, takeLoan, tickLoans } from '@/game/paths/credit';
import { countWork, tickPaths } from '@/game/paths/paths.tick';
import { collateralValue, computeNetWorth } from '@/game/selectors/hq';

const HOUR_MS = 3_600_000;
const found = (focus: 'mercenary' | 'trader' = 'trader'): GameState => foundCorporation({ name: 'Test', motto: '', focus });
const atRank = (state: GameState, focus: (typeof FOCUS_IDS)[number], rank: number): GameState =>
  RANK_STEPS[focus].filter(step => step.rank <= rank).reduce((s, step) => countPath(s, step.counter, step.goal), state);

describe('ranks', () => {
  it('starts every path at rank 1 and needs each rank in turn', () => {
    const state = found();
    for (const focus of FOCUS_IDS) expect(pathRank(state, focus)).toBe(1);
    const skipped = countPath(state, 'supplyFilled', RANK_STEPS.trader.find(step => step.counter === 'supplyFilled')!.goal);
    expect(pathRank(skipped, 'trader')).toBe(1);
    expect(pathRank(atRank(skipped, 'trader', 3), 'trader')).toBe(4);
  });

  it('opens a thing at its rank, whatever the focus', () => {
    const state = found('mercenary');
    expect(rankOpens(state, 'credit')).toBe(false);
    expect(rankOpens(atRank(state, 'trader', 2), 'credit')).toBe(true);
  });

  it('raises a count to a value and never lowers it', () => {
    const state = raisePath(raisePath(found(), 'partnersAtOnce', 2), 'partnersAtOnce', 1);
    expect(pathCount(state, 'partnersAtOnce')).toBe(2);
  });

  it('counts new fights, sites, runs and jobs once', () => {
    const before = found('mercenary');
    const fleet = before.systems.fleet;
    const after = { ...before, systems: { ...before.systems, fleet: {
      ...fleet,
      combatLog: [{ id: 'combat-a-1', victory: true }, { id: 'combat-a-2', victory: false }, { id: 'raid-a-3', victory: true }],
      discoveries: [{ id: 'work-x' }, { id: 'seen-y' }],
      tradeRoutes: [{ id: 'r', totalRunsCompleted: 1, lastRunProfit: 900 }],
    } } } as unknown as GameState;
    const counted = countWork(before, after, 2);
    expect(pathsOf(counted).counts).toEqual({ fightLessons: 14, fightsWon: 1, sitesWorked: 1, tradeEarned: 900, jobsFinished: 2 });
    expect(pathsOf(countWork(after, counted, 0)).counts).toEqual(pathsOf(counted).counts);
  });

  it('tells of a new rank once', () => {
    const state = atRank(found(), 'trader', 2);
    const first = tickPaths(state, state, state.lastUpdatedAt, 0);
    expect(first.news.map(item => item.title).filter(title => title.includes('rank'))).toEqual(['Trader rank 2: Credit']);
    expect(tickPaths(first.state, first.state, state.lastUpdatedAt, 0).news).toEqual([]);
  });
});

describe('following several paths', () => {
  it('has room for one more with each path at rank 3', () => {
    let state = found();
    expect(focusSlots(state)).toBe(1);
    state = atRank(state, 'trader', 3);
    expect(focusSlots(state)).toBe(2);
    state = FOCUS_IDS.reduce((s, focus) => atRank(s, focus, 3), found());
    expect(focusSlots(state)).toBe(4);
  });

  it('replaces the only one, adds when there is room, and keeps at least one', () => {
    const swapped = withFocusToggled(found(), 'explorer')!;
    expect(corpFocuses(swapped.corp)).toEqual(['explorer']);
    expect(withFocusToggled(swapped, 'explorer')).toBeNull();
    const two = withFocusToggled(atRank(found(), 'trader', 3), 'mercenary')!;
    expect(corpFocuses(two.corp)).toEqual(['trader', 'mercenary']);
    expect(withFocusToggled(two, 'explorer')).toBeNull();
    expect(corpFocuses(withFocusToggled(two, 'trader')!.corp)).toEqual(['mercenary']);
  });

  it('makes the licences of every path followed cheaper', () => {
    const price = (focus: 'mercenary' | 'explorer') => {
      const state = found();
      return licencePrice({ ...state, corp: { ...state.corp, moreFocuses: [focus] } }, 'patrol');
    };
    expect(price('mercenary')).toBeLessThan(LICENCES.patrol.steps[0].price);
    expect(price('explorer')).toBe(LICENCES.patrol.steps[0].price);
  });
});

describe('credit', () => {
  const ready = () => atRank(found(), 'trader', 2);
  const term = LOAN_TERMS[0];

  it('lends a share of ships and stock once open', () => {
    expect(creditLeft(found())).toBe(0);
    const state = ready();
    expect(creditLeft(state)).toBe(Math.floor(collateralValue(state) * CREDIT_SHARE));
    expect(takeLoan(state, creditLeft(state) + 1, term.hours)).toBeNull();
  });

  it('costs only its fee in net worth and counts when held an hour', () => {
    const state = ready();
    const loaned = takeLoan(state, 10_000, term.hours)!;
    expect(loaned.resources.credits).toBe(state.resources.credits + 10_000);
    expect(computeNetWorth(loaned)).toBeCloseTo(computeNetWorth(state) - 10_000 * term.fee, 0);
    const id = pathsOf(loaned).loans![0].id;
    expect(pathCount(repayLoan(loaned, id)!, 'loansRepaid')).toBe(0);
    expect(pathCount(repayLoan({ ...loaned, lastUpdatedAt: loaned.lastUpdatedAt + HOUR_MS }, id)!, 'loansRepaid')).toBe(1);
  });

  it('is collected on its date', () => {
    const loaned = takeLoan(ready(), 10_000, term.hours)!;
    const due = pathsOf(loaned).loans![0].dueAt;
    expect(tickLoans(loaned, due - 1).state).toBe(loaned);
    const paid = tickLoans(loaned, due).state;
    expect(pathsOf(paid).loans).toEqual([]);
    expect(pathCount(paid, 'loansRepaid')).toBe(1);
  });

  it('takes what is there when the bank is short, adds a fee and blocks new loans until paid', () => {
    const loaned = takeLoan(ready(), 10_000, term.hours)!;
    const poor = { ...loaned, resources: { ...loaned.resources, credits: 300 } };
    const late = tickLoans(poor, pathsOf(loaned).loans![0].dueAt).state;
    expect(late.resources.credits).toBe(0);
    expect(pathsOf(late).loans![0]).toMatchObject({ late: true, owed: Math.ceil((10_000 * (1 + term.fee) - 300) * (1 + LATE_FEE)) });
    expect(creditLeft(late)).toBe(0);
    const rich = { ...late, resources: { ...late.resources, credits: 50_000 } };
    const settled = tickLoans(rich, pathsOf(loaned).loans![0].dueAt + 60_000).state;
    expect(pathsOf(settled).loans).toEqual([]);
    expect(pathCount(settled, 'loansRepaid')).toBe(0);
  });
});
