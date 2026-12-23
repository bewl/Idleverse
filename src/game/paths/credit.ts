import { payIsk } from '@/game/history/ledger';
import type { GameState } from '@/types/game.types';
import type { Loan, PathNews } from '@/types/paths.types';
import { formatCredits } from '@/game/resources/resourceRegistry';
import { countPath, pathRank, pathsOf, rankOpens, withPaths } from '@/game/paths/ranks';
import { treeValue } from '@/game/tree/effects';
import { collateralValue } from '@/game/selectors/hq';
import { interestOver } from '@/game/tree/traderRules';

const HOUR_MS = 3_600_000;

/** <summary>The share of what its ships and stock would sell for that a corporation can owe at once.</summary> */
export const CREDIT_SHARE = 0.75;

/** <summary>The most loans open at once.</summary> */
export const MAX_LOANS = 3;

/** <summary>The smallest loan, in marks.</summary> */
export const MIN_LOAN = 5_000;

/** <summary>What is added to a loan that is not paid back by its date, as a share of what is left.</summary> */
export const LATE_FEE = 0.1;

/** <summary>How long a loan that was not paid in time runs on before the next late fee, in hours.</summary> */
export const LATE_EXTENSION_HOURS = 12;

/** <summary>How long a loan must be held to count toward a rank, in hours.</summary> */
export const LOAN_COUNTS_AFTER_HOURS = 1;

/** <summary>One offer: how long the money is lent for and what it costs.</summary> */
export interface LoanTerm {
  hours: number;
  /** <summary>The fee as a share of the amount.</summary> */
  fee: number;
}

/** <summary>The terms on offer, shortest first.</summary> */
export const LOAN_TERMS: readonly LoanTerm[] = [
  { hours: 4, fee: 0.03 },
  { hours: 12, fee: 0.06 },
  { hours: 24, fee: 0.1 },
];

/** <summary>The terms on offer to a corporation, with the fees its skills get it.</summary> */
export function loanTerms(state: GameState): readonly LoanTerm[] {
  const cut = treeValue(state, 'loanFee');
  return cut === 0 ? LOAN_TERMS : LOAN_TERMS.map(term => ({ ...term, fee: term.fee * (1 - cut) }));
}

/** <summary>The most loans the corporation can have open at once.</summary> */
export function maxLoans(state: GameState): number {
  return Math.max(1, MAX_LOANS + treeValue(state, 'loanMax'));
}

/** <summary>True once the bank lends to the corporation: from its rank, or sooner with a skill.</summary> */
export function creditOpen(state: GameState): boolean {
  return rankOpens(state, 'credit') || (treeValue(state, 'creditSooner') > 0 && pathRank(state, 'trader') >= 1);
}

/** <summary>What the bank would lend the corporation in all if it owed nothing: a share of its ships and stock.</summary> */
export function creditTotal(state: GameState): number {
  return collateralValue(state) * Math.max(0, CREDIT_SHARE + treeValue(state, 'loanShare'));
}

/** <summary>What the corporation owes the bank.</summary> */
export function creditOwed(state: GameState): number {
  return (pathsOf(state).loans ?? []).reduce((sum, loan) => sum + loan.owed, 0);
}

/** <summary>The most the corporation could borrow now: a share of its ships and stock, less what it owes. Nothing while a loan is late.</summary> */
export function creditLeft(state: GameState): number {
  const loans = pathsOf(state).loans ?? [];
  if (!creditOpen(state) || loans.length >= maxLoans(state) || loans.some(loan => loan.late)) return 0;
  return Math.max(0, Math.floor(creditTotal(state) - creditOwed(state)));
}

/**
 * <summary>Borrows marks on one of the terms on offer.</summary>
 * <returns>The new state, or null when the amount is too small or more than the corporation can borrow.</returns>
 */
export function takeLoan(state: GameState, amount: number, hours: number): GameState | null {
  const term = loanTerms(state).find(option => option.hours === hours);
  const sum = Math.floor(amount);
  if (!term || sum < MIN_LOAN || sum > creditLeft(state)) return null;
  const nowMs = state.lastUpdatedAt;
  const loans = pathsOf(state).loans ?? [];
  const loan: Loan = { id: `loan-${nowMs}-${loans.length}`, amount: sum, owed: Math.ceil(sum * (1 + term.fee)), borrowedAt: nowMs, dueAt: nowMs + hours * HOUR_MS };
  return withPaths(payIsk(state, 'borrowed', sum), { loans: [...loans, loan] });
}

function settle(state: GameState, loan: Loan, nowMs: number): GameState {
  const paid = withPaths(
    payIsk(state, 'repaid', -loan.owed),
    { loans: (pathsOf(state).loans ?? []).filter(other => other.id !== loan.id) },
  );
  const counts = !loan.late && nowMs - loan.borrowedAt >= LOAN_COUNTS_AFTER_HOURS * HOUR_MS;
  return counts ? countPath(paid, 'loansRepaid') : paid;
}

/** <summary>Pays a loan back before its date.</summary>
 * <returns>The new state, or null when the bank cannot cover it.</returns> */
export function repayLoan(state: GameState, loanId: string): GameState | null {
  const loan = (pathsOf(state).loans ?? []).find(entry => entry.id === loanId);
  if (!loan || (state.resources.credits ?? 0) < loan.owed) return null;
  return settle(state, loan, state.lastUpdatedAt);
}

/** <summary>Pays what skills earn in interest and collects loans that fall due. One the bank cannot cover takes what is there, adds a late fee to the rest and runs on; a late loan is collected as soon as the marks is there.</summary> */
export function tickLoans(state: GameState, nowMs: number): { state: GameState; news: PathNews[] } {
  const news: PathNews[] = [];
  const interest = interestOver(state, nowMs - state.lastUpdatedAt);
  let s = interest > 0 ? payIsk(state, 'other', interest) : state;
  for (const loan of pathsOf(state).loans ?? []) {
    const bank = s.resources.credits ?? 0;
    const due = nowMs >= loan.dueAt;
    if (!due && !loan.late) continue;
    if (bank >= loan.owed) {
      s = settle(s, loan, nowMs);
      news.push({ title: 'Loan repaid', body: `${formatCredits(loan.owed)} was paid from the bank.`, at: nowMs, tone: 'good' });
      continue;
    }
    if (!due) continue;
    const taken = Math.max(0, Math.floor(bank));
    const owed = Math.ceil((loan.owed - taken) * (1 + LATE_FEE));
    s = withPaths(
      payIsk(s, 'repaid', -taken),
      { loans: (pathsOf(s).loans ?? []).map(entry => entry.id === loan.id ? { ...loan, owed, late: true, dueAt: nowMs + LATE_EXTENSION_HOURS * HOUR_MS } : entry) },
    );
    news.push({ title: 'Loan overdue', body: `The bank held ${formatCredits(taken)}. ${formatCredits(owed)} is still owed, including a ${Math.round(LATE_FEE * 100)}% late fee.`, at: nowMs, tone: 'bad', toast: true });
  }
  return { state: s, news };
}
