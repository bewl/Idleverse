import { costsOf, incomeOf, worthIn, worthTotal } from '@/game/history/window';
import type { HqEnv } from '@/ui/features/hq/model/env';
import { fightCount, fightsIn, fleetTime } from '@/ui/features/hq/model/fleets';
import { clock, count, full, percent, plain, signed } from '@/ui/features/hq/model/format';
import { madeIn } from '@/ui/features/hq/model/industry';
import { activeSources, amountOf, moneyPage, sourceLabel } from '@/ui/features/hq/model/money';
import { GO } from '@/ui/features/hq/model/paths';
import { gauge, isk, largest, link, sum, table, when, word } from '@/ui/features/hq/model/parts';
import { eventsIn } from '@/ui/features/hq/model/progress';
import { runCount, runProfit, runsIn, runsTable } from '@/ui/features/hq/model/runs';
import { regionStandings } from '@/ui/features/hq/model/territory';
import { HQ_COLOR, type HqPage, type HqReportPart } from '@/ui/features/hq/model/types';

const list = (items: readonly string[]): string => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

/** <summary>The period in words and numbers, one part for each area that had something to tell.</summary> */
export function reportPage(env: HqEnv): HqPage {
  const earned = incomeOf(env.io);
  const spent = costsOf(env.io);
  const { income, costs } = activeSources(env);
  const readings = worthIn(env.state, env.window, env.worth);
  const start = readings[0];
  const end = worthTotal(readings[readings.length - 1]?.worth ?? env.worth);
  const gained = start ? end - worthTotal(start.worth) : 0;
  const runs = runsIn(env);
  const fights = fightsIn(env);
  const { won, lost } = fightCount(env);
  const made = madeIn(env);
  const finds = env.state.systems.fleet.discoveries.filter(find => find.fleetId && find.timestamp >= env.window.from);
  const regions = largest(regionStandings(env).filter(region => (env.by[`i:${region.index}`] ?? 0) >= 1), region => env.by[`i:${region.index}`] ?? 0);
  const events = eventsIn(env);
  const fleets = env.fleets.map(fleet => ({ fleet, spent: fleetTime(env, fleet), earned: env.by[`f:${fleet.id}`] ?? 0 })).filter(entry => entry.spent.total > 0);
  const parts: HqReportPart[] = [
    { title: 'Money', go: ['money'], text: `Income was ${plain(earned)} mk and costs were ${plain(spent)}, so you kept ${signed(earned - spent)}.${income.length ? ` Most came from ${list(income.slice(0, 2).map(id => `${sourceLabel(id).toLowerCase()} (${signed(amountOf(env.io, id))})`))}.` : ''}${costs.length ? ` The largest cost was ${sourceLabel(costs[0]).toLowerCase()} (${signed(amountOf(env.io, costs[0]))}).` : ''}`, table: moneyPage(env).tables?.[0] },
    ...(runs.length ? [{ title: 'Trade', go: ['trade'], text: `${count(runCount(env), 'run')} finished and made ${signed((env.io.trade ?? 0) + (env.io.cargo ?? 0))}, ${signed(runProfit(runs) / runs.length)} each on average.`, table: runsTable(env, largest(runs, run => (run.income ?? run.cost) - run.cost), 'Runs, best first', 5) }] : []),
    ...(fleets.length ? [{ title: 'Fleets', go: ['performance'], text: `Your ${count(fleets.length, 'fleet')} spent ${percent(sum(fleets, entry => entry.spent.work) / sum(fleets, entry => entry.spent.total))} of the time at work and ${percent(sum(fleets, entry => entry.spent.travel) / sum(fleets, entry => entry.spent.total))} flying empty.`, table: table('report-fleets', 'Fleets', ['Fleet', 'At work', 'Flying empty', 'Earned'], fleets.map(entry => [link(entry.fleet.name, GO.fleet(entry.fleet.id)), gauge(entry.spent.work / entry.spent.total), gauge(entry.spent.travel / entry.spent.total, HQ_COLOR.plain), isk(entry.earned, true)]), '', { limit: 8 }) }] : []),
    ...(fights.length ? [{ title: 'Fights', go: ['combat'], text: `${count(won, 'fight')} won and ${full(lost)} lost, for ${plain(env.io.bounties ?? 0)} mk in bounties.` }] : []),
    ...(made.length ? [{ title: 'Industry', go: ['industry'], text: `Goods worth ${plain(sum(made, entry => entry.worth))} mk were made, most of it ${env.good(made[0].id)} (${full(made[0].units)} units).` }] : []),
    ...(finds.length ? [{ title: 'Exploration', go: ['discoveries'], text: `${count(finds.length, 'site')} worked, for ${plain(sum(finds, find => find.credits ?? 0))} mk and the goods found there.` }] : []),
    ...(regions.length ? [{ title: 'Territory', go: ['influence'], text: `Influence grew most in ${list(regions.slice(0, 2).map(region => `${region.name} (${signed(env.by[`i:${region.index}`] ?? 0)})`))}.` }] : []),
    { title: 'What happened', go: ['log'], text: events.length ? `${count(events.length, 'event')} on record, ${full(events.filter(event => event.tone === 'bad').length)} of them bad news.` : 'Nothing on record in this period.', table: events.length ? table('report-events', 'Latest events', ['Time', 'What', 'Details'], events.slice(0, 40).map(event => [when(env, event.at), word(event.title, event.tone === 'bad' ? HQ_COLOR.badText : undefined), word(event.body ?? '–')]), '', { limit: 8 }) : undefined },
  ];
  return {
    sub: `${clock(env.window.from, env.now)} to ${env.window.to >= env.now ? 'now' : clock(env.window.to, env.now)}`,
    report: { lead: start ? `Net worth went from ${plain(worthTotal(start.worth))} to ${plain(end)} mk, ${gained === 0 ? 'no change' : signed(gained)}.` : `Net worth is ${plain(env.netWorth)} mk.`, parts },
  };
}
