import type { FleetWing, PlayerFleet, ShipInstance, ShipClass } from '@/types/game.types';
import type { FightRecord, HistoryBucket } from '@/types/history.types';
import { idleRepairRate } from '@/game/tree/siteRules';
import { selectFleetOverview } from '@/game/selectors/fleets';
import { DOCTRINE_DEFINITIONS, HULL_DEFINITIONS, MODULE_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { getFleetStorageCapacity, getWingCargoCapacity, getWingCargoUsed } from '@/game/systems/fleet/wings.logic';
import type { HqEnv } from '@/ui/features/hq/model/env';
import { capital, clock, count, full, percent, plain, signed, span } from '@/ui/features/hq/model/format';
import { aboard, aboardText, fleetDoing, fleetNext, isWorking, nowPanel, shipDoing, wingDoing } from '@/ui/features/hq/model/motion';
import { GO, inCommand, onMap } from '@/ui/features/hq/model/paths';
import { changeTile, columnChart, conditionCell, conditionColor, fleetCell, gauge, isk, largest, link, none, num, overTime, sideBySide, sum, systemCell, table, tile, time, when, word } from '@/ui/features/hq/model/parts';
import { runsTable } from '@/ui/features/hq/model/runs';
import { HQ_COLOR, type HqColumnChart, type HqPage, type HqTable, type HqWingCard } from '@/ui/features/hq/model/types';

/** <summary>How fleets spend their time, with the colour of each part.</summary> */
export const TIME_PARTS = [{ label: 'At work', color: '#22d3ee' }, { label: 'Flying empty', color: '#1f8299' }, { label: 'Idle', color: '#64748b' }] as const;
const NO_FLEETS = 'No fleets yet. A fleet is listed here as soon as you form one from your ships.';

/** <summary>A ship's condition, 0 to 100.</summary> */
export const conditionOf = (ship: ShipInstance): number => Math.max(0, 100 - ship.hullDamage);
const averageCondition = (ships: readonly ShipInstance[]): number => (ships.length ? sum(ships, conditionOf) / ships.length : 100);
/** <summary>A ship's name.</summary> */
export const shipName = (env: HqEnv, ship: ShipInstance): string => env.shipNames.get(ship.id) ?? 'Ship';
const classOf = (ship: ShipInstance): ShipClass => HULL_DEFINITIONS[ship.shipDefinitionId]?.shipClass ?? 'frigate';
const hullOf = (ship: ShipInstance): string => HULL_DEFINITIONS[ship.shipDefinitionId]?.name ?? 'Ship';
const repairMs = (env: HqEnv, ships: readonly ShipInstance[]): number => Math.max(0, ...ships.map(ship => (ship.hullDamage / idleRepairRate(env.state)) * 1000));

/** <summary>How a fleet spent the period, in milliseconds.</summary> */
export function fleetTime(env: HqEnv, fleet: PlayerFleet): { work: number; travel: number; idle: number; total: number } {
  const total = env.timedMs(env.window, fleet.createdAt);
  const work = Math.min(total, (env.by[`w:${fleet.id}`] ?? 0) * 1000);
  const travel = Math.min(total - work, (env.by[`t:${fleet.id}`] ?? 0) * 1000);
  return { work, travel, idle: total - work - travel, total };
}

const oreOf = (by: Record<string, number>, fleetId: string): number => sum(Object.entries(by).filter(([key]) => key.startsWith(`o:${fleetId}|`)), ([, units]) => units);

/** <summary>How many fights were won and lost in the period, also when the oldest of them are no longer listed.</summary> */
export function fightCount(env: HqEnv, fleetId?: string): { won: number; lost: number } {
  const listed = fightsIn(env, fleetId);
  const of = (key: string) => sum(Object.entries(env.by).filter(([name]) => (fleetId ? name === `${key}:${fleetId}` : name.startsWith(`${key}:`))), ([, fights]) => fights);
  return { won: Math.max(of('v'), listed.filter(fight => fight.won).length), lost: Math.max(of('d'), listed.filter(fight => !fight.won).length) };
}

/** <summary>What every fleet is doing now.</summary> */
export function fleetNowTable(env: HqEnv, fleets: readonly PlayerFleet[] = env.fleets, title = 'Every fleet'): HqTable {
  return table('fleet-now', title, ['Fleet', 'Doing now', 'Where', 'Progress', 'Time left', 'Next', 'Aboard'], fleets.map(fleet => {
    const doing = fleetDoing(env, fleet);
    return [link(fleet.name, GO.fleet(fleet.id)), word(doing.text, doing.short === 'Idle' ? HQ_COLOR.warnText : undefined), systemCell(env, fleet.currentSystemId), gauge(doing.flight?.fraction ?? null), time(doing.flight?.leftMs ?? null), word(fleetNext(env, fleet)), word(aboardText(env, fleet))];
  }), NO_FLEETS);
}

/** <summary>Ships with their pilot, place, condition and worth.</summary> */
export function shipTable(env: HqEnv, ships: readonly ShipInstance[], title = 'Every ship', id = 'ships'): HqTable {
  return table(id, title, ['Ship', 'Hull', 'Fleet', 'Pilot', 'Where', 'Doing now', 'Condition', 'Worth'], ships.map(ship => {
    const pilot = env.pilot(ship.assignedPilotId);
    return [
      link(shipName(env, ship), GO.ship(env, ship)), word(hullOf(ship)), fleetCell(env, ship.fleetId, 'No fleet'), pilot ? link(pilot.name, GO.pilot(pilot.id)) : none('No pilot'),
      systemCell(env, ship.systemId), word(shipDoing(env, ship).short), conditionCell(conditionOf(ship)), isk(env.shipWorth(ship)),
    ];
  }), 'No ships in space yet. Ships show here once they are deployed from the hangar.', { limit: 15 });
}

/** <summary>Every fight on record in the period, newest first.</summary> */
export function fightsIn(env: HqEnv, fleetId?: string): FightRecord[] {
  return env.history.fights.filter(fight => fight.at >= env.window.from && fight.at <= env.window.to && (!fleetId || fight.fleetId === fleetId)).reverse();
}

/** <summary>A table of fights.</summary> */
export function fightTable(env: HqEnv, fights: readonly FightRecord[], title = 'Every fight'): HqTable {
  return table('fights', title, ['Against', 'Time', 'Fleet', 'Where', 'Result', 'Bounty', 'Damage taken', 'Cargo taken'], fights.map(fight => [
    word(fight.enemy), when(env, fight.at), fleetCell(env, fight.fleetId, fight.fleet), systemCell(env, fight.systemId),
    word(fight.won ? 'Won' : 'Lost', fight.won ? HQ_COLOR.goodText : HQ_COLOR.badText), isk(fight.bounty), num(fight.damage, `${fight.damage.toFixed(1)}%`), num(fight.unitsLost),
  ]), 'No fights in this period. Patrols, raids and ambushes are listed here.', { limit: 12 });
}

function wingCard(env: HqEnv, fleet: PlayerFleet, wing: FleetWing, withFleet: boolean): HqWingCard {
  const doing = wingDoing(env, fleet, wing);
  const used = getWingCargoUsed(wing);
  const room = getWingCargoCapacity(wing, env.state.systems.fleet.ships, 0, { pilots: env.state.systems.fleet.pilots, modifiers: env.state.modifiers });
  return {
    id: wing.id, name: withFleet ? `${fleet.name} · ${wing.name}` : wing.name, kind: `${capital(wing.type)} wing`, text: doing.flight ? `${doing.text}, ${span(doing.flight.leftMs)} left` : doing.text, color: doing.color, go: GO.wing(fleet.id, wing.id),
    hold: used > 0 ? { text: `${plain(used)} of ${plain(room)} m³ aboard`, percent: room > 0 ? used / room * 100 : 100 } : null,
    ships: env.shipsOf(wing.shipIds).map(ship => ({
      id: ship.id, name: shipName(env, ship), hull: hullOf(ship), shipClass: classOf(ship), pilot: env.pilot(ship.assignedPilotId)?.name ?? null, condition: conditionOf(ship), go: GO.ship(env, ship),
    })),
  };
}

function wingBoard(env: HqEnv, fleets: readonly PlayerFleet[]) {
  return { items: fleets.flatMap(fleet => (fleet.wings ?? []).filter(wing => wing.shipIds.length > 0).map(wing => wingCard(env, fleet, wing, fleets.length > 1))), empty: 'No wings with ships in them yet.' };
}

function timeChart(env: HqEnv, fleets: readonly PlayerFleet[]): HqColumnChart {
  const shares = fleets.map(fleet => ({ fleet, spent: fleetTime(env, fleet) })).filter(entry => entry.spent.total > 0);
  return columnChart('fleet-time', 'Where each fleet’s time went', shares.map(({ fleet, spent }) => ({
    label: fleet.name, go: GO.fleet(fleet.id), segments: [spent.work, spent.travel, spent.idle].map((ms, index) => ({ value: (ms / spent.total) * 100, color: TIME_PARTS[index].color, label: TIME_PARTS[index].label })),
  })), 'Nothing recorded in this period yet. Time is counted from now on.', { legend: TIME_PARTS, everyLabel: true, format: value => `${Math.round(value)}%` });
}

/** <summary>Fleets, right now.</summary> */
export function fleetsPage(env: HqEnv): HqPage {
  const overview = selectFleetOverview(env.state, [...env.summaries.values()]);
  const idle = [...env.summaries.values()].filter(fleet => fleet.state === 'idle' && fleet.shipCount > 0);
  const flights = env.fleets.map(fleet => fleetDoing(env, fleet).flight).filter(flight => flight !== null).sort((a, b) => a.leftMs - b.leftMs);
  const loose = env.ships.filter(ship => !ship.fleetId);
  return {
    sub: 'What every fleet is doing at this moment',
    tiles: [
      tile('Working', `${env.fleets.filter(fleet => isWorking(env, fleet)).length} of ${overview.fleetCount}`, `room for ${overview.maxFleets}`),
      tile('Idle', full(idle.length), idle.map(fleet => fleet.name).join(', ') || undefined, HQ_COLOR.warnText, idle.length === 1 ? GO.fleet(idle[0].id) : undefined),
      tile('In flight', full(flights.length), flights[0] ? `next arrives in ${span(flights[0].leftMs)}` : undefined),
      tile('Ships', full(env.ships.length), loose.length ? `${loose.length} without a fleet` : undefined, HQ_COLOR.warnText, ['ships']),
      tile('Condition', percent(averageCondition(env.ships) / 100), 'average of all ships'),
    ],
    first: [fleetNowTable(env)],
    tables: loose.length ? [shipTable(env, loose, 'Ships without a fleet', 'loose-ships')] : [],
  };
}

/** <summary>How fleets did over the period, side by side.</summary> */
export function performancePage(env: HqEnv): HqPage {
  const earned = (fleet: PlayerFleet) => env.by[`f:${fleet.id}`] ?? 0;
  const total = sum(env.fleets, earned);
  const before = env.byBefore && sum(env.fleets, fleet => env.byBefore?.[`f:${fleet.id}`] ?? 0);
  const times = env.fleets.map(fleet => fleetTime(env, fleet));
  const measured = sum(times, spent => spent.total);
  const best = largest(env.fleets, earned)[0];
  const mines = env.fleets.some(fleet => oreOf(env.by, fleet.id) > 0);
  return {
    sub: 'What each fleet brought in and how it spent its time',
    tiles: [
      changeTile('Earned by fleets', signed(total), total, before),
      tile('Per hour', signed(total / env.hours)),
      tile('At work', measured > 0 ? percent(sum(times, spent => spent.work) / measured) : '–', measured > 0 ? `${percent(sum(times, spent => spent.idle) / measured)} idle` : 'nothing recorded yet'),
      tile('Earned most', best && earned(best) > 0 ? best.name : '–', best && earned(best) > 0 ? signed(earned(best)) : undefined, undefined, best && earned(best) > 0 ? GO.fleet(best.id) : undefined),
    ],
    charts: [
      sideBySide('fleet-earned', 'Earned by each fleet', largest(env.fleets, earned).map(fleet => ({ label: fleet.name, value: earned(fleet), color: HQ_COLOR.active, go: GO.fleet(fleet.id), note: 'earned' })), NO_FLEETS),
      timeChart(env, env.fleets),
    ],
    tables: [table('fleet-compare', 'Fleets side by side', ['Fleet', 'Earned', 'Per hour', ...(mines ? ['Ore mined'] : []), 'At work', 'Idle', 'Fights won', 'Condition'], env.fleets.map((fleet, index) => {
      const spent = times[index];
      const { won, lost } = fightCount(env, fleet.id);
      const share = (ms: number, color: string) => gauge(spent.total > 0 ? ms / spent.total : null, color);
      return [
        link(fleet.name, GO.fleet(fleet.id)), isk(earned(fleet), true), isk(earned(fleet) / env.hours, true), ...(mines ? [num(oreOf(env.by, fleet.id))] : []),
        share(spent.work, TIME_PARTS[0].color), share(spent.idle, TIME_PARTS[2].color),
        won + lost ? num(won, `${full(won)} of ${full(won + lost)}`) : num(0, '–', HQ_COLOR.soft),
        conditionCell(averageCondition(env.shipsOf(fleet.shipIds))),
      ];
    }), NO_FLEETS)],
  };
}

/** <summary>Every wing, with its ships.</summary> */
export function wingsPage(env: HqEnv): HqPage {
  const wings = env.fleets.flatMap(fleet => (fleet.wings ?? []).map(wing => ({ fleet, wing })));
  const kinds = new Map<string, number>();
  for (const { wing } of wings) kinds.set(wing.type, (kinds.get(wing.type) ?? 0) + 1);
  return {
    sub: 'The groups inside your fleets, each with one job',
    tiles: [
      tile('Wings', full(wings.length), `in ${count(env.fleets.length, 'fleet')}`),
      ...largest([...kinds], ([, amount]) => amount).slice(0, 3).map(([kind, amount]) => tile(capital(kind), full(amount), amount === 1 ? 'wing' : 'wings')),
    ],
    wings: wingBoard(env, env.fleets),
    tables: [table('wings', 'Every wing', ['Wing', 'Fleet', 'Type', 'Leader', 'Ships', 'Doing now', 'Condition', 'Worth'], wings.map(({ fleet, wing }) => {
      const ships = env.shipsOf(wing.shipIds);
      const leader = env.pilot(wing.commanderId);
      return [link(wing.name, GO.wing(fleet.id, wing.id)), link(fleet.name, GO.fleet(fleet.id)), word(capital(wing.type)), leader ? link(leader.name, GO.pilot(leader.id)) : none('No leader'), num(ships.length), word(wingDoing(env, fleet, wing).text), conditionCell(averageCondition(ships)), isk(sum(ships, ship => env.shipWorth(ship)))];
    }), 'No wings yet. Every fleet starts with one.', { limit: 15 })],
  };
}

/** <summary>Every ship the corporation flies.</summary> */
export function shipsPage(env: HqEnv): HqPage {
  const hurt = env.ships.filter(ship => ship.hullDamage > 0);
  const hulls = new Map<string, ShipInstance[]>();
  for (const ship of env.ships) hulls.set(hullOf(ship), [...(hulls.get(hullOf(ship)) ?? []), ship]);
  const empty = env.ships.filter(ship => !ship.assignedPilotId);
  return {
    sub: 'Every ship in space, whoever flies it',
    tiles: [
      tile('Ships', full(env.ships.length), `${count(hulls.size, 'hull')} in use`),
      tile('Worth', plain(sum(env.ships, ship => env.shipWorth(ship))), 'with their modules', undefined, GO.type('Ships')),
      tile('Damaged', full(hurt.length), hurt.length ? `all sound in ${span(repairMs(env, hurt))} of rest` : undefined, HQ_COLOR.warnText),
      tile('Without a pilot', full(empty.length), undefined),
    ],
    charts: [sideBySide('hull-counts', 'Ships by hull', largest([...hulls], ([, list]) => list.length).map(([hull, list]) => ({ label: hull, value: list.length, color: '#3987e5', note: 'ships' })), 'No ships in space yet.', full)],
    tables: [shipTable(env, env.ships)],
  };
}

/** <summary>Fights over the period.</summary> */
export function fightsPage(env: HqEnv): HqPage {
  const fights = fightsIn(env);
  const { won, lost } = fightCount(env);
  const bounty = env.io.bounties ?? 0;
  const fightsOf = (bucket: HistoryBucket, key: string) => sum(Object.entries(bucket.by ?? {}).filter(([name]) => name.startsWith(`${key}:`)), ([, count]) => count);
  return {
    sub: 'Every fight, won or lost',
    tiles: [
      tile('Fights', full(won + lost), won + lost ? `${percent(won / (won + lost))} won` : undefined),
      changeTile('Bounties', signed(bounty), bounty, env.ioBefore && (env.ioBefore.bounties ?? 0), 'more', GO.source('bounties')),
      tile('Damage per fight', fights.length ? `${(sum(fights, fight => fight.damage) / fights.length).toFixed(1)}%` : '–'),
      tile('Cargo taken by pirates', full(sum(fights, fight => fight.unitsLost)), 'units'),
    ],
    charts: [columnChart('fights-time', 'Fights won and lost', overTime(env, [{ label: 'Won', color: HQ_COLOR.good, of: bucket => fightsOf(bucket, 'v') }, { label: 'Lost', color: HQ_COLOR.bad, of: bucket => fightsOf(bucket, 'd') }], true), 'No fights in this period.', { legend: [{ label: 'Won', color: HQ_COLOR.good }, { label: 'Lost', color: HQ_COLOR.bad }], format: full })],
    tables: [fightTable(env, fights)],
  };
}

/** <summary>One fleet.</summary> */
export function fleetPage(env: HqEnv, id: string): HqPage | null {
  const fleet = env.fleet(id);
  const summary = env.summaries.get(id);
  if (!fleet || !summary) return null;
  const ships = env.shipsOf(fleet.shipIds);
  const earned = env.by[`f:${id}`] ?? 0;
  const spent = fleetTime(env, fleet);
  const fights = fightsIn(env, id);
  const ore = oreOf(env.by, id);
  const commander = env.pilot(fleet.commanderId);
  const { pilots } = env.state.systems.fleet;
  const capacity = getFleetStorageCapacity(fleet, env.state.systems.fleet.ships, pilots, env.state.modifiers);
  const pay = sum(ships, ship => env.pilot(ship.assignedPilotId)?.payrollPerDay ?? 0);
  const time = (bucket: HistoryBucket, key: string) => (bucket.by?.[`${key}:${id}`] ?? 0) * 1000;
  const routes = env.routes.filter(route => route.fleetId === id);
  const cargo = aboard(env, fleet);
  return {
    sub: `${count(ships.length, 'ship')}${commander ? `, led by ${commander.name}` : ', no commander'}`,
    links: [inCommand(id), onMap(fleet.currentSystemId)],
    now: nowPanel(env, fleetDoing(env, fleet), fleet.currentSystemId, [
      { label: 'Next', value: fleetNext(env, fleet) },
      { label: 'Aboard', value: `${aboardText(env, fleet)}${capacity > 0 && cargo.length ? `, room for ${plain(capacity)} m³` : ''}` },
      { label: 'Fighting style', value: DOCTRINE_DEFINITIONS[fleet.doctrine]?.label ?? capital(fleet.doctrine) },
      { label: 'Combat rating', value: full(summary.combatRating) },
    ]),
    tiles: [
      changeTile('Earned', signed(earned), earned, env.byBefore && (env.byBefore[`f:${id}`] ?? 0)),
      tile('Per hour', signed(earned / env.hours)),
      tile('At work', spent.total > 0 ? percent(spent.work / spent.total) : '–', spent.total > 0 ? `${percent(spent.travel / spent.total)} flying empty, ${percent(spent.idle / spent.total)} idle` : 'nothing recorded yet'),
      ...(ore > 0 ? [tile('Ore mined', full(ore), `${plain(ore / env.hours)} per hour`)] : []),
      ...(fights.length ? [tile('Fights won', `${full(fightCount(env, id).won)} of ${full(fightCount(env, id).won + fightCount(env, id).lost)}`)] : []),
      tile('Condition', percent(averageCondition(ships) / 100), ships.some(ship => ship.hullDamage > 0) ? `sound after ${span(repairMs(env, ships))} of rest` : 'no damage', undefined),
      tile('Worth', plain(sum(ships, ship => env.shipWorth(ship))), pay > 0 ? `pilots cost ${plain(pay)} a day` : undefined),
    ],
    charts: [
      columnChart('fleet-isk', 'Earned over time', overTime(env, [{ label: 'earned', color: HQ_COLOR.active, of: bucket => bucket.by?.[`f:${id}`] ?? 0 }], true), 'This fleet brought in no marks in this period. What it earns directly shows here.'),
      columnChart('fleet-hours', 'At work and flying empty', overTime(env, [
        { label: 'At work', color: TIME_PARTS[0].color, of: bucket => time(bucket, 'w') }, { label: 'Flying empty', color: TIME_PARTS[1].color, of: bucket => time(bucket, 't') },
      ], true), 'Nothing recorded in this period yet.', { legend: TIME_PARTS.slice(0, 2), format: span }),
    ],
    wings: wingBoard(env, [fleet]),
    tables: [
      shipTable(env, ships, 'Its ships'),
      ...(routes.length ? [runsTable(env, env.history.runs.filter(run => run.fleetId === id && run.endedAt >= env.window.from).reverse(), 'Its trade runs')] : []),
      ...(fights.length ? [fightTable(env, fights, 'Its fights')] : []),
      ...(cargo.length ? [table('aboard', 'Aboard now', ['Goods', 'Units', 'Worth'], cargo.map(([good, units]) => [link(env.good(good), GO.item(good)), num(units), isk(units * env.priceAtHq(good))]), '')] : []),
    ],
  };
}

/** <summary>One wing.</summary> */
export function wingPage(env: HqEnv, id: string): HqPage | null {
  const fleet = env.fleets.find(entry => entry.wings?.some(wing => wing.id === id));
  const wing = fleet?.wings?.find(entry => entry.id === id);
  if (!fleet || !wing) return null;
  const ships = env.shipsOf(wing.shipIds);
  const leader = env.pilot(wing.commanderId);
  const room = getWingCargoCapacity(wing, env.state.systems.fleet.ships, 0, { pilots: env.state.systems.fleet.pilots, modifiers: env.state.modifiers });
  const escort = fleet.wings?.find(entry => entry.id === wing.escortWingId);
  return {
    sub: `${capital(wing.type)} wing of ${fleet.name}`,
    links: [inCommand(fleet.id)],
    now: nowPanel(env, wingDoing(env, fleet, wing), ships[0]?.systemId ?? fleet.currentSystemId, [
      { label: 'Leader', value: leader?.name ?? 'None' }, { label: 'Escort', value: escort?.name ?? 'None' },
    ]),
    tiles: [
      tile('Ships', full(ships.length)),
      tile('Aboard', full(getWingCargoUsed(wing)), `holds ${plain(room)} m³`),
      tile('Condition', percent(averageCondition(ships) / 100)),
      tile('Worth', plain(sum(ships, ship => env.shipWorth(ship)))),
    ],
    tables: [shipTable(env, ships, 'Its ships')],
  };
}

/** <summary>One ship.</summary> */
export function shipPage(env: HqEnv, id: string): HqPage | null {
  const ship = env.ship(id);
  if (!ship) return null;
  const hull = HULL_DEFINITIONS[ship.shipDefinitionId];
  const pilot = env.pilot(ship.assignedPilotId);
  const fleet = ship.fleetId ? env.fleet(ship.fleetId) : undefined;
  const mined = env.by[`s:${id}`] ?? 0;
  const slots = (['high', 'mid', 'low'] as const).flatMap(slot => Array.from({ length: Math.max(hull?.moduleSlots[slot] ?? 0, ship.fittedModules[slot].length) }, (_, index) => ({ slot, module: ship.fittedModules[slot][index] })));
  return {
    sub: `${hull?.name ?? 'Ship'}${fleet ? ` in ${fleet.name}` : ', without a fleet'}`,
    links: [...(fleet ? [inCommand(fleet.id)] : []), onMap(ship.systemId)],
    now: nowPanel(env, shipDoing(env, ship), ship.systemId, [{ label: 'Pilot', value: pilot?.name ?? 'None' }, { label: 'In space since', value: clock(ship.deployedAt, env.now) }]),
    tiles: [
      tile('Condition', percent(conditionOf(ship) / 100), ship.hullDamage > 0 ? `sound after ${span(repairMs(env, [ship]))} of rest` : 'no damage', ship.hullDamage > 0 ? conditionColor(conditionOf(ship)) : undefined),
      tile('Worth', plain(env.shipWorth(ship)), hull ? `hull ${plain(env.priceAtHq(hull.resourceId))}` : undefined),
      tile('Pilot', pilot?.name ?? 'None', pilot ? `morale ${Math.round(pilot.morale)}%` : undefined, undefined, pilot ? GO.pilot(pilot.id) : undefined),
      ...(mined > 0 ? [changeTile('Ore mined', full(mined), mined, env.byBefore && (env.byBefore[`s:${id}`] ?? 0))] : []),
    ],
    charts: mined > 0 ? [columnChart('ship-ore', 'Ore mined over time', overTime(env, [{ label: 'units', color: HQ_COLOR.mining, of: bucket => bucket.by?.[`s:${id}`] ?? 0 }], true), 'No ore mined in this period.')] : [],
    tables: [table('fitting', 'Fitted modules', ['Slot', 'Module', 'Effect', 'Worth'], slots.map(({ slot, module }) => [
      word(`${capital(slot)} slot`), module ? link(MODULE_DEFINITIONS[module]?.name ?? module, GO.item(module)) : none('Empty'),
      module ? word(Object.entries(MODULE_DEFINITIONS[module]?.effects ?? {}).map(([effect, value]) => effectText(effect, value)).join(', ') || '–') : none(), module ? isk(env.priceAtHq(module)) : num(0, '–', HQ_COLOR.soft),
    ]), 'This hull has no module slots.')],
  };
}

function effectText(effect: string, value: number): string {
  const name = effect.replace(/-/g, ' ');
  return Math.abs(value) < 5 ? `${value > 0 ? '+' : '−'}${Math.round(Math.abs(value) * 100)}% ${name}` : `${value > 0 ? '+' : '−'}${full(Math.abs(value))} ${name}`;
}
