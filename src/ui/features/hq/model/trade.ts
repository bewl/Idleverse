import type { TradeRoute } from '@/types/game.types';
import { openContracts } from '@/game/paths/contract.rules';
import { CONTRACT_NAME, contractPayer, contractTitle, contractWorth, goodLabel, unitsReady } from '@/game/paths/contracts';
import { partnerPays, partnerRules, partnersOf } from '@/game/paths/partners';
import { hopsFrom } from '@/game/paths/places';
import { MARKET_GROUPS } from '@/game/selectors/market';
import { corpRows } from '@/game/selectors/npcCorps';
import { tradeRouteIskPerHour, tradeRouteStatus } from '@/game/selectors/trade';
import { npcCorpLabel } from '@/game/systems/corporations/npcCorps';
import { FACTION_DEFINITIONS, FACTION_ORDER } from '@/game/systems/factions/faction.config';
import { getStandingLabel, getStationInSystem } from '@/game/systems/factions/faction.logic';
import { getLocalPrice } from '@/game/systems/market/market.logic';
import type { Contract } from '@/types/paths.types';
import { assetsOf, assetTable } from '@/ui/features/hq/model/assets';
import type { HqEnv } from '@/ui/features/hq/model/env';
import { capital, clock, count, full, percent, plain, price, signed, signedPercent, span } from '@/ui/features/hq/model/format';
import { fleetDoing, nowPanel } from '@/ui/features/hq/model/motion';
import { GO, onMap } from '@/ui/features/hq/model/paths';
import { change, changeTile, columnChart, fleetCell, gauge, isk, largest, link, none, num, overTime, sideBySide, sum, systemCell, table, tile, time, word } from '@/ui/features/hq/model/parts';
import { profitOf, runCount, runProfit, runsIn, runsTable, runsUnlisted } from '@/ui/features/hq/model/runs';
import { HQ_COLOR, type HqCell, type HqPage, type HqTable } from '@/ui/features/hq/model/types';
import { ROUTE_STATUS } from '@/ui/utils/routeStatus';

const NO_ROUTES = 'No trade routes yet. Each route you set up from the galaxy map is listed here with what it earns.';
const WORD_COLOR: Partial<Record<string, string>> = { pending: HQ_COLOR.warnText, danger: HQ_COLOR.badText, idle: HQ_COLOR.soft };

/** <summary>What a route's fleet is doing for it now, with the colour for trouble.</summary> */
export function routeState(env: HqEnv, route: TradeRoute): { text: string; color?: string } {
  const status = ROUTE_STATUS[tradeRouteStatus(env.state, route)];
  return { text: status.text, color: WORD_COLOR[status.dot] };
}

/** <summary>Routes with what they carry, what they are doing and what they earned.</summary> */
export function routeTable(env: HqEnv, routes: readonly TradeRoute[], title = 'Every route'): HqTable {
  return table('routes', title, ['Route', 'Cargo', 'From', 'Flown by', 'Now', 'Runs', 'Profit', 'Per hour'], routes.map(route => {
    const profit = env.by[`r:${route.id}`] ?? 0;
    const now = routeState(env, route);
    return [
      link(route.name, GO.route(route.id)), link(env.good(route.resourceId), GO.item(route.resourceId)), systemCell(env, route.fromSystemId), fleetCell(env, route.fleetId),
      word(now.text, now.color), num(runCount(env, route.id)), isk(profit, true), isk(profit / env.hours, true),
    ];
  }), NO_ROUTES);
}

/** <summary>Trade routes and what they earned.</summary> */
export function tradePage(env: HqEnv): HqPage {
  const runs = runsIn(env);
  const profit = (env.io.trade ?? 0) + (env.io.cargo ?? 0);
  const before = env.ioBefore && (env.ioBefore.trade ?? 0) + (env.ioBefore.cargo ?? 0);
  const active = env.routes.filter(route => route.enabled);
  const waiting = active.filter(route => routeState(env, route).color);
  const of = (route: TradeRoute) => env.by[`r:${route.id}`] ?? 0;
  const best = largest(env.routes, of)[0];
  return {
    sub: 'What your routes carry and what they bring in',
    tiles: [
      changeTile('Profit', signed(profit), profit, before, 'more', GO.source('trade')),
      tile('Per hour', signed(profit / env.hours)),
      tile('Runs finished', runCount(env) || !runsUnlisted(env) ? full(runCount(env)) : '–', runs.length ? `${signed(runProfit(runs) / runs.length)} each` : undefined, undefined, ['runs']),
      tile('Routes running', `${active.length - waiting.length} of ${env.routes.length}`, waiting.length ? `${waiting.length} waiting or paused` : undefined, HQ_COLOR.warnText),
      tile('Best route', best && of(best) > 0 ? best.name : '–', best && of(best) > 0 ? signed(of(best)) : undefined, undefined, best && of(best) > 0 ? GO.route(best.id) : undefined),
    ],
    charts: [
      columnChart('trade-time', 'Profit over time', overTime(env, [{ label: 'profit', color: HQ_COLOR.trade, of: bucket => (bucket.io.trade ?? 0) + (bucket.io.cargo ?? 0) }]), 'No trade in this period.'),
      sideBySide('trade-routes', 'Profit by route', largest(env.routes, of).slice(0, 12).map(route => ({ label: route.name, value: of(route), color: HQ_COLOR.trade, go: GO.route(route.id), note: 'profit' })), NO_ROUTES),
    ],
    tables: [routeTable(env, env.routes), runsTable(env, runs, 'Latest runs', 6)],
  };
}

/** <summary>Every run in the period.</summary> */
export function runsPage(env: HqEnv): HqPage {
  const runs = runsIn(env);
  const judged = runs.flatMap(run => { const profit = profitOf(run); return profit === null ? [] : [{ run, profit }]; });
  const ranked = largest(judged, entry => entry.profit);
  const [best, worst] = [ranked[0], ranked[ranked.length - 1]];
  const goods = largest([...new Set(judged.map(entry => entry.run.resourceId))].map(id => ({ id, profit: sum(judged.filter(entry => entry.run.resourceId === id), entry => entry.profit) })), entry => entry.profit);
  const flight = runs.length ? sum(runs, run => run.endedAt - run.startedAt) / runs.length : 0;
  return {
    sub: 'Every trip that finished, with the last 400 listed',
    tiles: [
      tile('Runs', full(runCount(env)), judged.length ? `${signed(sum(judged, entry => entry.profit) / judged.length)} each` : undefined),
      tile('Best run', best ? signed(best.profit) : '–', best && env.good(best.run.resourceId), undefined, best && GO.run(best.run.routeId, best.run.id)),
      tile('Worst run', worst ? signed(worst.profit) : '–', worst && env.good(worst.run.resourceId), undefined, worst && GO.run(worst.run.routeId, worst.run.id)),
      tile('Average flight', runs.length ? span(flight) : '–', 'loading to unloading'),
      tile('Units per run', runs.length ? full(sum(runs, run => run.units) / runs.length) : '–', 'on average'),
    ],
    charts: [
      sideBySide('run-profits', 'Profit of the latest runs', judged.slice(0, 40).reverse().map(({ run, profit }) => ({ label: clock(run.endedAt, env.now), value: profit, color: profit < 0 ? HQ_COLOR.bad : HQ_COLOR.trade, go: GO.run(run.routeId, run.id), note: `${env.good(run.resourceId)}, ${run.route}` })), 'No runs finished in this period.', signed),
      sideBySide('run-goods', 'Profit by cargo', goods.slice(0, 12).map(entry => ({ label: env.good(entry.id), value: entry.profit, color: HQ_COLOR.trade, go: GO.item(entry.id), note: 'profit' })), 'No runs finished in this period.'),
    ].map(chart => (chart.id === 'run-profits' ? { ...chart, everyLabel: false } : chart)),
    tables: [runsTable(env, runs, 'Every run', 20)],
  };
}

function stationName(env: HqEnv, systemId: string): string {
  const system = env.system(systemId);
  return system ? getStationInSystem(system, env.state.galaxy.seed, env.systems.indexOf(system))?.name ?? system.name : 'Station';
}

/** <summary>The stations the corporation knows and deals with.</summary> */
export function stationsPage(env: HqEnv): HqPage {
  const hops = hopsFrom(env.state.galaxy.seed, env.homeId);
  const known = env.systems.filter(system => system.stationId && env.charted(system.id));
  const list = known.map(system => {
    const routes = env.routes.filter(route => route.fromSystemId === system.id || route.toSystemId === system.id);
    const runs = runsIn(env).filter(run => run.fromSystemId === system.id || run.toSystemId === system.id);
    return { system, routes, runs, earned: env.by[`y:${system.id}`] ?? 0, held: sum(assetsOf(env).filter(asset => asset.place === system.id), asset => asset.worth) };
  }).sort((a, b) => b.routes.length - a.routes.length || b.runs.length - a.runs.length || (hops.get(a.system.id) ?? 999) - (hops.get(b.system.id) ?? 999));
  const top = largest(list, entry => entry.held)[0];
  const moved = largest(list.filter(entry => entry.earned !== 0), entry => Math.abs(entry.earned)).slice(0, 14);
  return {
    sub: 'Every station in the systems you know',
    tiles: [
      tile('Known stations', full(known.length), `of ${full(env.systems.filter(system => system.stationId).length)} in the galaxy`),
      tile('On your routes', full(list.filter(entry => entry.routes.length > 0).length)),
      tile('Most goods held at', top && top.held > 0 ? top.system.name : '–', top && top.held > 0 ? `${plain(top.held)} of assets` : undefined, undefined, top && top.held > 0 ? GO.station(top.system.id) : undefined),
    ],
    charts: [sideBySide('station-isk', 'Sales less purchases at each system', moved.map(entry => ({ label: entry.system.name, value: entry.earned, color: HQ_COLOR.trade, go: GO.station(entry.system.id), note: 'net marks' })), 'Nothing was bought or sold at stations in this period.', value => signed(value))],
    tables: [table('stations', 'Every known station', ['System', 'Station', 'Held by', 'Jumps from HQ', 'Your routes', 'Runs', 'Net marks', 'You hold here'], list.map(entry => [
      link(entry.system.name, GO.station(entry.system.id)), word(stationName(env, entry.system.id)), word(entry.system.factionId ? FACTION_DEFINITIONS[entry.system.factionId].shortName : 'Nobody', entry.system.factionId ? undefined : HQ_COLOR.soft),
      hops.has(entry.system.id) ? num(hops.get(entry.system.id) ?? 0) : none(), num(entry.routes.length), num(entry.runs.length), isk(entry.earned, true), isk(entry.held),
    ]), 'No stations known yet.', { limit: 20 })],
  };
}

/** <summary>One station: its prices against the average, and what the corporation does there.</summary> */
export function stationPage(env: HqEnv, id: string): HqPage | null {
  const system = env.system(id);
  if (!system?.stationId || !env.charted(id)) return null;
  const { prices } = env.state.systems.market;
  const goods = MARKET_GROUPS.filter(group => group.id !== 'hulls').flatMap(group => group.ids.map(good => ({ good, group: group.label, average: prices[good] ?? 0 }))).filter(entry => entry.average > 0)
    .map(entry => { const local = getLocalPrice(env.state, entry.good, id); return { ...entry, price: local, gap: local / entry.average - 1, held: sum(assetsOf(env).filter(asset => asset.item === entry.good && asset.place === id), asset => asset.units) }; });
  const ranked = largest(goods, entry => entry.gap);
  const ends = [...ranked.slice(0, 6), ...ranked.slice(6).slice(-6)];
  const routes = env.routes.filter(route => route.fromSystemId === id || route.toSystemId === id);
  const runs = runsIn(env).filter(run => run.fromSystemId === id || run.toSystemId === id);
  const hops = hopsFrom(env.state.galaxy.seed, env.homeId).get(id);
  const here = assetsOf(env).filter(asset => asset.place === id);
  return {
    sub: `${stationName(env, id)}, ${hops === undefined ? 'no known way from HQ' : hops === 0 ? 'at HQ' : `${count(hops, 'jump')} from HQ`}`,
    links: [onMap(id)],
    tiles: [
      tile('Pays best for', ranked[0] ? env.good(ranked[0].good) : '–', ranked[0] && `${signedPercent(ranked[0].gap)} from average`, HQ_COLOR.goodText, ranked[0] && GO.item(ranked[0].good)),
      tile('Cheapest for', ranked.length ? env.good(ranked[ranked.length - 1].good) : '–', ranked.length ? `${signedPercent(ranked[ranked.length - 1].gap)} from average` : undefined, undefined, ranked.length ? GO.item(ranked[ranked.length - 1].good) : undefined),
      tile('Your routes', full(routes.length), `${count(runs.length, 'run')} in this period`),
      tile('Net marks here', signed(env.by[`y:${id}`] ?? 0), 'sales less purchases'),
      tile('You hold here', plain(sum(here, asset => asset.worth)), undefined, undefined, here.length ? GO.place(id) : undefined),
      tile('System', system.name, capital(system.security.replace('sec', '-sec')), undefined, GO.system(env, id)),
    ],
    charts: [sideBySide('station-gaps', 'Furthest from the average price', ends.map(entry => ({ label: env.good(entry.good), value: Math.round(entry.gap * 1000) / 10, color: entry.gap >= 0 ? HQ_COLOR.trade : HQ_COLOR.plain, go: GO.item(entry.good), note: `${price(entry.price)} here` })), '', value => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(Math.round(value))}%`)],
    tables: [
      ...(routes.length ? [routeTable(env, routes, 'Your routes through here')] : []),
      table('station-prices', 'Prices here', ['Good', 'Kind', 'Price here', 'Average price', 'Difference', 'You hold here'], largest(goods, entry => Math.abs(entry.gap)).map(entry => [link(env.good(entry.good), GO.item(entry.good)), word(entry.group), num(entry.price, price(entry.price)), num(entry.average, price(entry.average)), num(entry.gap, signedPercent(entry.gap), Math.abs(entry.gap) < 0.05 ? undefined : entry.gap > 0 ? HQ_COLOR.goodText : HQ_COLOR.warnText), entry.held > 0 ? num(entry.held) : num(0, '–', HQ_COLOR.soft)]), '', { limit: 12 }),
      ...(here.length ? [assetTable(env, 'station-assets', 'What you own here', here, ['Where'])] : []),
      ...(runs.length ? [runsTable(env, runs, 'Runs through here', 8)] : []),
    ],
  };
}

function contractProgress(contract: Contract): { fraction: number; done: string } {
  return contract.kind === 'protect'
    ? { fraction: (contract.guarded ?? 0) / Math.max(0.01, contract.guardHours ?? 1), done: `${(contract.guarded ?? 0).toFixed(1)} of ${full(contract.guardHours ?? 0)} hours` }
    : { fraction: (contract.delivered ?? 0) / Math.max(1, contract.units ?? 1), done: `${full(contract.delivered ?? 0)} of ${full(contract.units ?? 0)}` };
}

/** <summary>Contracts taken on, partners and loans.</summary> */
export function contractsPage(env: HqEnv): HqPage {
  const contracts = [...openContracts(env.state)].sort((a, b) => (a.dueAt ?? 0) - (b.dueAt ?? 0));
  const partners = partnersOf(env.state);
  const loans = env.state.paths?.loans ?? [];
  const past = env.history.events.filter(event => event.kind === 'contract' && event.at >= env.window.from).reverse();
  return {
    sub: 'What you promised others and what they pay for it',
    links: [{ label: 'Open contracts', to: { panel: 'paths' } }],
    tiles: [
      tile('Open contracts', full(contracts.length), contracts.length ? `worth ${plain(sum(contracts, contractWorth))}` : undefined),
      tile('Next due', contracts[0]?.dueAt ? span(contracts[0].dueAt - env.now) : '–', contracts[0] && contractTitle(env.state, contracts[0]), contracts[0]?.dueAt && contracts[0].dueAt - env.now < 3_600_000 && contractProgress(contracts[0]).fraction < 1 ? HQ_COLOR.warnText : undefined),
      tile('Partners', `${partners.length} of ${partnerRules(env.state).most}`, partners.length ? `pay ${plain(sum(partners.filter(partnerPays), partner => partner.payPerHour))} an hour` : undefined),
      tile('Owed on loans', plain(env.worth.loans), loans.length ? `next due in ${span(Math.min(...loans.map(loan => loan.dueAt)) - env.now)}` : 'no loans', undefined, ['networth']),
    ],
    tables: [
      table('contracts', 'Open contracts', ['Contract', 'Kind', 'For', 'Where', 'Progress', 'Done', 'Due in', 'Working on it', 'Pays'], contracts.map(contract => {
        const progress = contractProgress(contract);
        const route = env.routes.find(entry => entry.contractId === contract.id);
        const ready = contract.resourceId ? unitsReady(env.state, contract) : 0;
        return [
          word(contractTitle(env.state, contract)), word(CONTRACT_NAME[contract.kind]), word(contractPayer(env.state, contract)), systemCell(env, contract.systemId), gauge(progress.fraction), word(progress.done),
          time(contract.dueAt ? contract.dueAt - env.now : null), contract.fleetId ? fleetCell(env, contract.fleetId) : route ? link(route.name, GO.route(route.id)) : ready > 0 ? word(`${full(ready)} ready at HQ`) : none('Nobody'), isk(contractWorth(contract)),
        ];
      }), 'No open contracts. Contracts you accept are listed here until they are done.'),
      table('partners', 'Trading partners', ['Partner', 'Wants', 'Per day', 'Delivered today', 'Day ends in', 'Pays per hour', 'Days kept', 'Days missed'], partners.map(partner => [
        word(npcCorpLabel(env.state, partner.corpId)), link(goodLabel(partner.resourceId), GO.item(partner.resourceId)), num(partner.unitsPerDay), gauge(partner.delivered / Math.max(1, partner.unitsPerDay), HQ_COLOR.active, full(partner.delivered)), time(partner.dayEndsAt - env.now),
        isk(partner.payPerHour), num(partner.daysKept), num(partner.daysMissed, undefined, partner.daysMissed > 0 ? HQ_COLOR.warnText : undefined),
      ]), 'No trading partners. They open at rank 4 of the Trader path.'),
      table('contract-news', 'What happened with them', ['Time', 'What', 'Details'], past.map(event => [{ ...num(event.at, clock(event.at, env.now)), left: true }, word(event.title, event.tone === 'bad' ? HQ_COLOR.badText : undefined), word(event.body ?? '–')]), 'Nothing in this period.', { limit: 10 }),
    ],
  };
}

/** <summary>What factions and corporations think of you.</summary> */
export function standingPage(env: HqEnv): HqPage {
  const factions = FACTION_ORDER.map(id => ({ ...FACTION_DEFINITIONS[id], rep: env.state.systems.factions.rep[id] ?? 0 }));
  const corps = corpRows(env.state).filter(row => row.kind !== 'own');
  const systemsOf = (id: string) => env.systems.filter(system => system.factionId === id);
  return {
    sub: 'How the four factions and other corporations see you',
    links: [{ label: 'Open Corporations', to: { panel: 'corporations' } }],
    tiles: [
      ...largest(factions, faction => faction.rep).map(faction => tile(faction.shortName, signed(faction.rep), getStandingLabel(faction.rep))),
      tile('Corporations known', full(corps.filter(row => row.kind === 'known').length), `${corps.filter(row => row.kind === 'unidentified').length} seen but not identified`),
    ],
    charts: [sideBySide('standings', 'Standing with each faction', factions.map(faction => ({ label: faction.shortName, value: faction.rep, color: faction.color, note: getStandingLabel(faction.rep) })), '', signed)],
    tables: [
      table('factions', 'Factions', ['Faction', 'Standing', 'Level', 'Systems held', 'Systems you know'], factions.map(faction => [word(faction.name), num(faction.rep, signed(faction.rep), faction.rep < 0 ? HQ_COLOR.badText : undefined), word(getStandingLabel(faction.rep)), num(systemsOf(faction.id).length), num(systemsOf(faction.id).filter(system => env.charted(system.id)).length)]), ''),
      table('corps', 'Corporations', ['Corporation', 'Faction', 'Trades in', 'Home', 'Contact', 'Routes seen'], corps.map(row => [word(row.name, row.kind === 'unidentified' ? HQ_COLOR.soft : undefined), word(row.factionName), row.speciality ? word(row.speciality) : none('Not known'), row.homeId ? systemCell(env, row.homeId) : none('Not known'), num(row.contact, row.contact.toFixed(row.contact % 1 ? 1 : 0)), num(row.routesSeen)]), 'You have met no other corporations yet. Trade and archives bring contact.', { limit: 15 }),
    ],
  };
}

/** <summary>One trade route.</summary> */
export function routePage(env: HqEnv, id: string): HqPage | null {
  const route = env.routes.find(entry => entry.id === id);
  const runs = runsIn(env, id);
  if (!route && !env.history.runs.some(run => run.routeId === id)) return null;
  const last = runs[0] ?? env.history.runs.filter(run => run.routeId === id).slice(-1)[0];
  const profit = env.by[`r:${id}`] ?? 0;
  const [from, to, good] = [route?.fromSystemId ?? last.fromSystemId, route?.toSystemId ?? last.toSystemId, route?.resourceId ?? last.resourceId];
  const fleet = route && env.fleet(route.fleetId);
  const flight = runs.length ? sum(runs, run => run.endedAt - run.startedAt) / runs.length : 0;
  const pace = route ? tradeRouteIskPerHour(env.state, route, env.systems) : null;
  const facts: HqCell[][] = [];
  const line = (label: string, cell: HqCell) => facts.push([word(label), cell]);
  if (route) {
    line('Units per run', num(route.amountPerRun));
    line('Runs since it began', num(route.totalRunsCompleted));
    line('Last run', route.lastRunProfit === null ? none('None yet') : isk(route.lastRunProfit, true));
    line('Lost to pirates', isk(route.pirateLossTotal ?? 0));
    if (route.legs?.length) line('Stops', num(route.legs.length));
  }
  const price = (systemId: string) => env.charted(systemId) ? getLocalPrice(env.state, good, systemId) : 0;
  const [note, color] = change(profit, env.byBefore && (env.byBefore[`r:${id}`] ?? 0));
  return {
    sub: `${env.good(good)} from ${env.place(from)} to ${env.place(to)}${route ? '' : ', this route is gone'}`,
    links: [onMap(from)],
    now: route && fleet ? { ...nowPanel(env, fleetDoing(env, fleet), fleet.currentSystemId, [{ label: 'Aboard', value: `${full(route.inTransit)} units` }, { label: 'Paid for it', value: plain(route.buyCostForTransit) }, { label: 'Fleet', value: fleet.name }]), title: routeState(env, route).text } : undefined,
    tiles: [
      tile('Profit', signed(profit), note, color),
      tile('Per hour', signed(profit / env.hours), pace ? `${signed(pace)} expected at today’s prices` : undefined),
      tile('Runs', full(runCount(env, id)), runs.length ? `${signed(runProfit(runs) / runs.length)} each` : undefined),
      tile('Average flight', runs.length ? span(flight) : '–'),
      ...(fleet ? [tile('Flown by', fleet.name, undefined, undefined, GO.fleet(fleet.id))] : []),
    ],
    charts: [sideBySide('route-runs', 'Profit of each run', runs.slice(0, 40).reverse().map(run => { const made = profitOf(run) ?? 0; return { label: clock(run.endedAt, env.now), value: made, color: made < 0 ? HQ_COLOR.bad : HQ_COLOR.trade, go: GO.run(id, run.id), note: `${full(run.units)} units` }; }), 'No runs finished in this period.', signed)].map(chart => ({ ...chart, everyLabel: runs.length <= 8 })),
    tables: [
      table('route-prices', 'Prices at both ends', ['End', 'System', 'Price now', 'From average'], ([['Buys at', from], ['Sells at', to]] as const).map(([label, systemId]) => {
        const average = env.state.systems.market.prices[good] ?? 0;
        return [word(label), env.charted(systemId) && env.system(systemId)?.stationId ? link(env.place(systemId), GO.station(systemId)) : systemCell(env, systemId), num(price(systemId), plain(price(systemId))), average > 0 && price(systemId) > 0 ? num(price(systemId) / average - 1, signedPercent(price(systemId) / average - 1)) : none()];
      }), ''),
      ...(facts.length ? [table('route-facts', 'About this route', ['What', 'Value'], facts, '')] : []),
      runsTable(env, runs, 'Its runs', 15),
    ],
  };
}

/** <summary>One finished run.</summary> */
export function runPage(env: HqEnv, id: string): HqPage | null {
  const run = env.history.runs.find(entry => entry.id === id);
  if (!run) return null;
  const profit = profitOf(run);
  const others = env.history.runs.filter(entry => entry.routeId === run.routeId && profitOf(entry) !== null);
  const average = others.length ? runProfit(others) / others.length : 0;
  const units = Math.max(1, run.units);
  return {
    sub: `${full(run.units)} ${env.good(run.resourceId)} from ${env.place(run.fromSystemId)} to ${env.place(run.toSystemId)}`,
    tiles: [
      tile('Profit', profit === null ? 'Stored' : signed(profit), profit !== null && others.length > 1 ? `${signed(profit - average)} against its average run` : undefined, profit !== null && profit < average ? HQ_COLOR.warnText : HQ_COLOR.goodText),
      tile('Bought for', plain(run.cost), `${price(run.cost / units)} each`),
      tile('Sold for', run.income === null ? '–' : plain(run.income), run.income === null ? 'kept in post storage' : `${price(run.income / units)} each`),
      tile('Return on cost', profit !== null && run.cost > 0 ? percent(profit / run.cost) : '–'),
      tile('Flight', span(run.endedAt - run.startedAt), `finished ${clock(run.endedAt, env.now)}`),
      ...(run.unitsLost > 0 ? [tile('Taken by pirates', full(run.unitsLost), 'units', HQ_COLOR.badText)] : []),
      tile('Fleet', env.fleet(run.fleetId)?.name ?? run.fleet, undefined, undefined, env.fleet(run.fleetId) && GO.fleet(run.fleetId)),
    ],
    charts: [sideBySide('run-compare', 'Beside the other runs of this route', others.slice(-24).map(entry => ({ label: clock(entry.endedAt, env.now), value: profitOf(entry) ?? 0, color: entry.id === id ? HQ_COLOR.active : HQ_COLOR.plain, go: GO.run(entry.routeId, entry.id), note: entry.id === id ? 'this run' : 'profit' })), 'This is the only run on record.', signed)].map(chart => ({ ...chart, everyLabel: false })),
  };
}
