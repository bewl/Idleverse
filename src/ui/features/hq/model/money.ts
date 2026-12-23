import type { HistoryBucket, IskSource } from '@/types/history.types';
import { COST_SOURCES, costsOf, earnedFrom, INCOME_SOURCES, incomeOf, worthIn, worthTotal, type CostSource, type IncomeSource, type TimeWindow } from '@/game/history/window';
import { ASSET_TYPES, assetsOf, assetTotal, placeTable } from '@/ui/features/hq/model/assets';
import type { HqEnv } from '@/ui/features/hq/model/env';
import { clock, full, percent, plain, signed, span } from '@/ui/features/hq/model/format';
import { GO } from '@/ui/features/hq/model/paths';
import { changeTile, columnChart, gauge, isk, largest, link, num, overTime, sideBySide, sum, table, tile, when, word } from '@/ui/features/hq/model/parts';
import { fightsIn } from '@/ui/features/hq/model/fleets';
import { profitOf, runsIn } from '@/ui/features/hq/model/runs';
import { HQ_COLOR, type HqCell, type HqLineChart, type HqPage, type HqPath } from '@/ui/features/hq/model/types';

/** <summary>Names and colours of the ways of earning.</summary> */
export const INCOME_INFO: Record<IncomeSource, { label: string; color: string; section?: HqPath }> = {
  trade: { label: 'Trade', color: HQ_COLOR.trade, section: ['trade'] }, industry: { label: 'Industry', color: HQ_COLOR.industry, section: ['industry'] },
  mining: { label: 'Mining', color: HQ_COLOR.mining, section: ['fleets'] }, bounties: { label: 'Bounties', color: HQ_COLOR.bounties, section: ['combat'] },
  exploration: { label: 'Exploration', color: HQ_COLOR.exploration, section: ['discoveries'] },
};
/** <summary>Names of the things marks is spent on.</summary> */
export const COST_LABEL: Record<CostSource, string> = {
  goods: 'Goods bought', couriers: 'Couriers', hiring: 'Hiring', wages: 'Pilot pay', posts: 'Posts', charters: 'Charters', expeditions: 'Expeditions', licences: 'Licences', fees: 'Fees and penalties',
};
const NO_INCOME = 'No income in this period.';
const SECTION_NAME: Record<string, string> = { trade: 'Trade', industry: 'Industry', fleets: 'Fleets', combat: 'Fights', discoveries: 'Discoveries' };
const sectionName = (id: string): string => SECTION_NAME[id] ?? id;
const isIncome = (id: string): id is IncomeSource => (INCOME_SOURCES as readonly string[]).includes(id);

/** <summary>What a source brought in or cost, costs below zero.</summary> */
export function amountOf(io: Partial<Record<IskSource, number>>, id: string): number {
  return isIncome(id) ? earnedFrom(io, id) : io[id as IskSource] ?? 0;
}

/** <summary>The name of a way of earning or spending.</summary> */
export function sourceLabel(id: string): string {
  return isIncome(id) ? INCOME_INFO[id].label : COST_LABEL[id as CostSource] ?? id;
}

/** <summary>The sources with marks in the period, income first, each largest first.</summary> */
export function activeSources(env: HqEnv): { income: IncomeSource[]; costs: CostSource[] } {
  return {
    income: largest(INCOME_SOURCES.filter(id => Math.abs(earnedFrom(env.io, id)) >= 1), id => earnedFrom(env.io, id)),
    costs: largest(COST_SOURCES.filter(id => (env.io[id] ?? 0) <= -1), id => -(env.io[id] ?? 0)),
  };
}

/** <summary>Marks that is neither income nor a cost: loans taken and repaid, and what moved without a known source.</summary> */
function otherMoves(env: HqEnv): Array<{ label: string; amount: number }> {
  return ([['borrowed', 'Borrowed'], ['repaid', 'Loans repaid'], ['other', 'Everything else']] as const).map(([id, label]) => ({ label, amount: env.io[id] ?? 0 })).filter(entry => Math.abs(entry.amount) >= 1);
}

/** <summary>Income and costs as columns over time.</summary> */
export function moneyColumns(env: HqEnv, window: TimeWindow = env.window, steps = 24) {
  const shown = INCOME_SOURCES.filter(id => Math.abs(earnedFrom(env.io, id)) >= 1);
  return { columns: overTime(env, shown.map(id => ({ label: INCOME_INFO[id].label, color: INCOME_INFO[id].color, of: (bucket: HistoryBucket) => earnedFrom(bucket.io, id) })), false, window, steps), legend: shown.map(id => ({ label: INCOME_INFO[id].label, color: INCOME_INFO[id].color })) };
}

/** <summary>Money in and out.</summary> */
export function moneyPage(env: HqEnv): HqPage {
  const { income, costs } = activeSources(env);
  const earned = incomeOf(env.io);
  const spent = costsOf(env.io);
  const before = env.ioBefore;
  const row = (id: string): HqCell[] => {
    const amount = amountOf(env.io, id);
    const whole = isIncome(id) ? earned : spent;
    return [link(sourceLabel(id), GO.source(id)), word(isIncome(id) ? 'Income' : 'Cost'), isk(amount, true), isk(amount / env.hours, true), gauge(whole > 0 ? Math.abs(amount) / whole : null, isIncome(id) ? INCOME_INFO[id].color : HQ_COLOR.cost), before ? isk(amountOf(before, id), true) : num(0, '–', HQ_COLOR.soft)];
  };
  const chart = moneyColumns(env);
  const others = otherMoves(env);
  return {
    sub: 'Where marks came from and where they went',
    tiles: [
      changeTile('Income', signed(earned), earned, before && incomeOf(before)),
      changeTile('Costs', signed(-spent), spent, before && costsOf(before), 'less', ['costs']),
      changeTile('Kept', signed(earned - spent), earned - spent, before && incomeOf(before) - costsOf(before)),
      tile('Kept per hour', signed((earned - spent) / env.hours)),
      ...others.map(entry => tile(entry.label, signed(entry.amount))),
    ],
    charts: [
      columnChart('income-time', 'Income over time', chart.columns, NO_INCOME, { legend: chart.legend }),
      columnChart('cost-time', 'Costs over time', overTime(env, [{ label: 'spent', color: HQ_COLOR.cost, of: bucket => costsOf(bucket.io) }]), 'Nothing was spent in this period.'),
    ],
    tables: [table('sources', 'Every way in and out', ['What', 'Kind', 'Amount', 'Per hour', 'Share', 'Period before'], [...income, ...costs].map(row), 'No marks moved in this period.')],
  };
}

/** <summary>What the corporation costs to run.</summary> */
export function costsPage(env: HqEnv): HqPage {
  const { costs } = activeSources(env);
  const spent = costsOf(env.io);
  const cargo = -(env.io.cargo ?? 0);
  return {
    sub: 'What it takes to run the corporation',
    tiles: [
      changeTile('Costs', signed(-spent), spent, env.ioBefore && costsOf(env.ioBefore), 'less'),
      tile('Per hour', signed(-spent / env.hours)),
      ...costs.slice(0, 3).map(id => changeTile(COST_LABEL[id], signed(env.io[id] ?? 0), -(env.io[id] ?? 0), env.ioBefore && -(env.ioBefore[id] ?? 0), 'less', GO.source(id))),
      tile('Paid for trade cargo', plain(cargo), 'taken off trade income, not counted here', undefined, GO.source('trade')),
    ],
    charts: [
      columnChart('cost-time', 'Costs over time', overTime(env, [{ label: 'spent', color: HQ_COLOR.cost, of: bucket => costsOf(bucket.io) }]), 'Nothing was spent in this period.'),
      sideBySide('cost-kinds', 'What it went on', costs.map(id => ({ label: COST_LABEL[id], value: -(env.io[id] ?? 0), color: HQ_COLOR.cost, go: GO.source(id), note: 'spent' })), 'Nothing was spent in this period.'),
    ],
    tables: [table('costs', 'Every cost', ['What', 'Amount', 'Per hour', 'Share'], costs.map(id => [link(COST_LABEL[id], GO.source(id)), isk(env.io[id] ?? 0, true), isk((env.io[id] ?? 0) / env.hours, true), gauge(spent > 0 ? -(env.io[id] ?? 0) / spent : null, HQ_COLOR.cost)]), 'Nothing was spent in this period.')],
  };
}

/** <summary>One way of earning or spending.</summary> */
export function sourcePage(env: HqEnv, id: string): HqPage | null {
  const income = isIncome(id);
  if (!income && !(COST_SOURCES as readonly string[]).includes(id)) return null;
  const amount = amountOf(env.io, id);
  const all = income ? incomeOf(env.io) : -costsOf(env.io);
  const goods = income ? largest(Object.entries(env.by).filter(([key]) => key.startsWith('g:')).map(([key, value]) => ({ good: key.slice(2), value })), entry => entry.value) : [];
  const runs = id === 'trade' ? runsIn(env) : [];
  const fights = id === 'bounties' ? fightsIn(env).filter(fight => fight.bounty > 0) : [];
  const finds = id === 'exploration' ? env.state.systems.fleet.discoveries.filter(find => (find.credits ?? 0) > 0 && find.timestamp >= env.window.from) : [];
  const fleets = largest([...new Set([...runs, ...fights].map(entry => entry.fleetId))].map(fleetId => ({
    fleetId, name: env.fleet(fleetId)?.name ?? [...runs, ...fights].find(entry => entry.fleetId === fleetId)?.fleet ?? 'A former fleet',
    value: sum(runs.filter(run => run.fleetId === fleetId), run => profitOf(run) ?? 0) + sum(fights.filter(fight => fight.fleetId === fleetId), fight => fight.bounty),
  })), entry => entry.value);
  const entries = runs.length + fights.length + finds.length;
  const section = income ? INCOME_INFO[id].section : undefined;
  const pay = id === 'wages' ? largest(env.pilots.filter(pilot => pilot.payrollPerDay > 0), pilot => pilot.payrollPerDay) : [];
  return {
    sub: income ? 'A way of earning' : 'A cost',
    links: section ? [{ label: `See all of ${sectionName(section[0])}`, go: section }] : [],
    tiles: [
      changeTile(income ? 'Earned' : 'Spent', signed(amount), Math.abs(amount), env.ioBefore && Math.abs(amountOf(env.ioBefore, id)), income ? 'more' : 'less'),
      tile('Per hour', signed(amount / env.hours)),
      tile(income ? 'Share of income' : 'Share of costs', all ? percent(Math.max(0, amount / all)) : '–', undefined, undefined, income ? ['money'] : ['costs']),
      ...(id === 'trade' ? [tile('Paid for cargo', plain(-(env.io.cargo ?? 0)), 'already taken off')] : []),
      ...(entries ? [tile('Entries', full(entries), `${plain(amount / entries)} mk on average`)] : []),
    ],
    charts: [columnChart('source-time', income ? 'Earned over time' : 'Spent over time', overTime(env, [{ label: income ? 'earned' : 'spent', color: income ? INCOME_INFO[id].color : HQ_COLOR.cost, of: bucket => (income ? 1 : -1) * amountOf(bucket.io, id) }]), income ? 'Nothing earned this way in this period.' : 'Nothing spent on this in this period.')],
    tables: [
      ...(fleets.length ? [table('source-fleets', 'By fleet', ['Fleet', 'Amount', 'Per hour', 'Share'], fleets.map(entry => [env.fleet(entry.fleetId) ? link(entry.name, GO.fleet(entry.fleetId)) : word(entry.name, HQ_COLOR.soft), isk(entry.value, true), isk(entry.value / env.hours, true), gauge(amount > 0 ? entry.value / amount : null, HQ_COLOR.plain)]), '')] : []),
      ...(runs.length ? [table('source-runs', 'Every run', ['Time', 'Run', 'Fleet', 'Profit'], runs.map(run => [when(env, run.endedAt), link(run.route, GO.run(run.routeId, run.id)), word(run.fleet), profitOf(run) === null ? word('Stored', HQ_COLOR.soft) : isk(profitOf(run) ?? 0, true)]), '', { limit: 12 })] : []),
      ...(fights.length ? [table('source-fights', 'Every bounty', ['Time', 'Against', 'Fleet', 'Bounty'], fights.map(fight => [when(env, fight.at), word(fight.enemy), word(fight.fleet), isk(fight.bounty, true)]), '', { limit: 12 })] : []),
      ...(finds.length ? [table('source-finds', 'Every site', ['Time', 'Site', 'Fleet', 'Marks'], finds.map(find => [when(env, find.timestamp), word(find.anomalyName), word(find.fleetName ?? '–'), isk(find.credits ?? 0, true)]), '', { limit: 12 })] : []),
      ...((id === 'industry' || id === 'mining') && goods.length ? [table('source-goods', 'Goods sold', ['Good', 'Marks', 'Share'], goods.map(entry => [link(env.good(entry.good), GO.item(entry.good)), isk(entry.value, true), gauge(entry.value / Math.max(1, sum(goods, item => item.value)), HQ_COLOR.plain)]), '', { limit: 12 })] : []),
      ...(pay.length ? [table('source-pay', 'Pay by pilot', ['Pilot', 'Pay per day'], pay.map(pilot => [link(pilot.name, GO.pilot(pilot.id)), isk(pilot.payrollPerDay)]), '', { limit: 15 })] : []),
    ],
  };
}

/** <summary>Net worth over a period as a line.</summary> */
export function worthChart(env: HqEnv, window: TimeWindow, title: string): HqLineChart {
  const readings = worthIn(env.state, window, env.worth);
  const keep = Math.max(1, Math.ceil(readings.length / 120));
  const points = readings.filter((_, index) => index % keep === 0 || index === readings.length - 1).map(reading => ({ at: reading.at, value: worthTotal(reading.worth) }));
  return { type: 'lines', id: 'worth', title, series: [{ label: 'Net worth', color: HQ_COLOR.active, points }], loose: true, format: plain, labelOf: at => clock(at, env.now), empty: 'Net worth is read every five minutes. The line starts with the second reading.' };
}

/** <summary>Net worth and what it is made of.</summary> */
export function netWorthPage(env: HqEnv): HqPage {
  const readings = worthIn(env.state, env.window, env.worth);
  const start = readings[0];
  const isNow = env.window.to >= env.now;
  const end = isNow ? env.worth : readings[readings.length - 1]?.worth ?? env.worth;
  const total = worthTotal(end);
  const assets = isNow ? assetTotal(env) : end.goods + end.ships + end.posts;
  const gained = start ? worthTotal(end) - worthTotal(start.worth) : 0;
  const loans = env.state.paths?.loans ?? [];
  const share = (value: number) => `${percent(total > 0 ? value / total : 0)} of net worth`;
  const part = (label: string, key: 'cash' | 'goods' | 'ships' | 'posts'): HqCell[] => [
    word(label), isk(end[key]), start ? isk(end[key] - start.worth[key], true) : num(0, '–', HQ_COLOR.soft), gauge(total > 0 ? end[key] / total : null, HQ_COLOR.plain),
  ];
  return {
    sub: isNow ? 'What the corporation is worth, and in what' : `What the corporation was worth on ${clock(env.window.to, env.now)}, and in what`,
    tiles: [
      tile('Net worth', plain(total), start ? `${signed(gained)} in this period` : undefined, gained < 0 ? HQ_COLOR.badText : HQ_COLOR.goodText),
      tile('Cash', plain(end.cash), share(end.cash)),
      tile('Assets', plain(assets), share(assets), undefined, isNow ? ['assets'] : undefined),
      tile('Owed on loans', plain(end.loans), !isNow ? undefined : loans[0] ? `next due in ${span(Math.min(...loans.map(loan => loan.dueAt)) - env.now)}` : 'no loans'),
    ],
    charts: [
      worthChart(env, env.window, 'Net worth over time'),
      sideBySide('worth-parts', isNow ? 'What it is made of' : 'What it was made of', [{ label: 'Cash', value: end.cash, color: HQ_COLOR.active, note: 'in the bank' }, ...(!isNow ? [['Goods and modules', end.goods] as const, ['Ships in space', end.ships] as const, ['Posts', end.posts] as const].map(([label, value]) => ({ label, value, color: HQ_COLOR.plain, note: 'worth' })) : ASSET_TYPES.map(type => ({ label: type.name, value: sum(assetsOf(env).filter(asset => asset.type === type.name), asset => asset.worth), color: type.color, go: GO.type(type.name), note: 'worth' })))], ''),
    ],
    tables: [
      table('worth-table', 'Parts of net worth', ['Part', isNow ? 'Now' : 'At the end', 'Change in this period', 'Share'], [part('Cash', 'cash'), part('Goods and modules in stock', 'goods'), part('Ships in space', 'ships'), part('Posts', 'posts'), ...(end.loans > 0 ? [[word('Loans'), isk(-end.loans, true), start ? isk(start.worth.loans - end.loans, true) : num(0, '–'), gauge(null)]] : [])], ''),
      ...(isNow && loans.length ? [table('loans', 'Loans', ['Borrowed', 'Amount', 'Still owed', 'Due in', 'State'], loans.map(loan => [when(env, loan.borrowedAt), isk(loan.amount), isk(loan.owed), num(loan.dueAt, span(loan.dueAt - env.now)), word(loan.late ? 'Late' : 'On time', loan.late ? HQ_COLOR.badText : HQ_COLOR.goodText)]), '')] : []),
      ...(isNow ? [placeTable(env)] : []),
    ],
  };
}
