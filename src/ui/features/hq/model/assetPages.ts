import { RESOURCE_REGISTRY } from '@/game/resources/resourceRegistry';
import { getLocalPrice } from '@/game/systems/market/market.logic';
import { MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';
import { ORE_YIELD_TABLE } from '@/game/systems/reprocessing/reprocessing.config';
import { ASSET_TYPES, assetPlaces, assetsOf, assetTable, assetTotal, IN_FLIGHT, placeName, placeTable, shareText, typeColor, type Asset, type IdleKind } from '@/ui/features/hq/model/assets';
import type { HqEnv } from '@/ui/features/hq/model/env';
import { count, full, plain, price, signedPercent, span } from '@/ui/features/hq/model/format';
import { fleetDoing, wingDoing } from '@/ui/features/hq/model/motion';
import { GO, onMap } from '@/ui/features/hq/model/paths';
import { columnChart, gauge, isk, largest, link, num, overTime, sideBySide, sum, systemCell, table, tile, time, word } from '@/ui/features/hq/model/parts';
import { shipTable } from '@/ui/features/hq/model/fleets';
import { HQ_COLOR, type HqCell, type HqPage, type HqTable } from '@/ui/features/hq/model/types';

const worthOf = (list: readonly Asset[]): number => sum(list, asset => asset.worth);
const byType = (list: readonly Asset[]) => ASSET_TYPES.map(type => ({ label: type.name, value: worthOf(list.filter(asset => asset.type === type.name)), color: type.color, go: GO.type(type.name), note: 'worth' }));
const IDLE_ORDER: readonly IdleKind[] = ['Goods production does not use', 'Waiting at stations', 'Spare modules', 'Ships in the hangar', 'Ships without a fleet', 'Damaged posts'];

/** <summary>Everything the corporation owns, by place, by type or by item.</summary> */
export function assetsPage(env: HqEnv): HqPage {
  const all = assetsOf(env);
  const { assetGroup, assetKind } = env.choices;
  const shown = assetKind === 'All' ? all : all.filter(asset => asset.type === assetKind);
  const groups = new Map<string, { title: string; list: Asset[]; go: Asset['go'] }>();
  for (const asset of shown) {
    const [key, title, go] = assetGroup === 'Place' ? [asset.place, placeName(env, asset.place), GO.place(asset.place)] : assetGroup === 'Type' ? [asset.type, asset.type, GO.type(asset.type)] : ['all', 'Every item', ['assets']];
    const group = groups.get(key) ?? { title, list: [], go };
    group.list.push(asset);
    groups.set(key, group);
  }
  const places = assetPlaces(env);
  const idle = all.filter(asset => asset.idle);
  return {
    sub: 'Everything the corporation owns, wherever it is',
    tiles: [
      tile('Assets', plain(assetTotal(env)), `${count(all.length, 'entry', 'entries')}`),
      tile('Cash', plain(env.worth.cash), env.worth.loans > 0 ? `${plain(env.worth.loans)} owed on loans` : 'on top of assets', undefined, ['networth']),
      tile('Places', full(places.length), places[0] ? `most: ${placeName(env, places[0].place)}` : undefined, undefined, places[0] && GO.place(places[0].place)),
      tile('In flight', plain(places.find(entry => entry.place === IN_FLIGHT)?.worth ?? 0), undefined, undefined, ['moving']),
      tile('Not in use', plain(worthOf(idle)), shareText(env, worthOf(idle)), undefined, ['unused']),
    ],
    charts: [sideBySide('asset-types', 'Worth by type', byType(all).filter(type => type.value > 0), 'You own nothing yet.')],
    choices: [
      { id: 'assetGroup', label: 'Grouped by', options: ['Place', 'Type', 'Item'], value: assetGroup },
      { id: 'assetKind', label: 'Showing', options: ['All', ...ASSET_TYPES.map(type => type.name)], value: assetKind },
    ],
    tables: [
      ...largest([...groups.values()], group => worthOf(group.list)).map((group, index) => ({ ...assetTable(env, `assets-${index}`, group.title, group.list, assetGroup === 'Place' ? ['Where'] : assetGroup === 'Type' ? ['Type'] : [], assetGroup === 'Item' ? 40 : 8), go: group.go })),
      ...(shown.length === 0 ? [assetTable(env, 'assets-none', 'Every item', [], [], 8, 'You own nothing of this type.')] : []),
      placeTable(env),
    ],
  };
}

/** <summary>Goods and ships between places.</summary> */
export function movingPage(env: HqEnv): HqPage {
  const { market } = env.state.systems;
  const prices = market.prices;
  const loads: Array<{ good: string; units: number; worth: number; from: string; to: string; fraction: number; left: number | null; how: HqCell }> = [];
  for (const shipment of market.shipments ?? []) {
    for (const [good, lot] of Object.entries(shipment.goods)) {
      loads.push({ good, units: lot.units, worth: lot.units * (prices[good] ?? 0), from: shipment.fromSystemId, to: shipment.toSystemId, fraction: (env.now - shipment.departedAt) / Math.max(1, shipment.arrivesAt - shipment.departedAt), left: Math.max(0, shipment.arrivesAt - env.now), how: word('Courier') });
    }
  }
  for (const fleet of env.fleets) {
    const { flight } = fleetDoing(env, fleet);
    const goods: Array<[string, number]> = [
      ...Object.entries(fleet.freight?.cargo ?? {}).map(([id, lot]): [string, number] => [id, lot.units]), ...Object.entries(fleet.cargoHold ?? {}),
      ...env.routes.filter(route => route.fleetId === fleet.id && route.inTransit > 0).map((route): [string, number] => [route.resourceId, route.inTransit]),
    ];
    if (flight) for (const [good, units] of goods) if (units > 0) loads.push({ good, units, worth: units * (prices[good] ?? 0), from: flight.route[0], to: flight.route[flight.route.length - 1], fraction: flight.fraction, left: flight.leftMs, how: link(fleet.name, GO.fleet(fleet.id)) });
    for (const wing of fleet.wings ?? []) {
      const own = wingDoing(env, fleet, wing).flight;
      if (own) for (const [good, units] of Object.entries(wing.cargoHold ?? {})) if (units > 0) loads.push({ good, units, worth: units * (prices[good] ?? 0), from: own.route[0], to: own.route[own.route.length - 1], fraction: own.fraction, left: own.leftMs, how: link(wing.name, GO.wing(fleet.id, wing.id)) });
    }
  }
  loads.sort((a, b) => (a.left ?? 0) - (b.left ?? 0));
  const flying = env.ships.filter(ship => ship.fleetOrder || (ship.fleetId && env.fleet(ship.fleetId)?.fleetOrder));
  const waiting = assetsOf(env).filter(asset => asset.idle === 'Waiting at stations');
  return {
    sub: 'Goods and ships between places',
    tiles: [
      tile('Goods in flight', plain(sum(loads, load => load.worth)), count(loads.length, 'load')),
      tile('Ships in flight', full(flying.length), `${plain(sum(flying, ship => env.shipWorth(ship)))} mk of ships`),
      tile('Waiting at stations', plain(worthOf(waiting)), 'bought or left there, not collected yet'),
      tile('Next goods arrive in', loads[0]?.left ? span(loads[0].left) : '–', loads[0] && env.good(loads[0].good)),
    ],
    tables: [
      table('loads', 'Goods in flight', ['Goods', 'Units', 'Worth', 'From', 'To', 'Carried by', 'Progress', 'Arrives in'], loads.map(load => [link(env.good(load.good), GO.item(load.good)), num(load.units), isk(load.worth), systemCell(env, load.from), systemCell(env, load.to), load.how, gauge(load.fraction), time(load.left)]), 'No goods are in flight. Cargo aboard flying fleets and with couriers shows here.'),
      assetTable(env, 'waiting', 'Waiting at stations', waiting, [], 12, 'Nothing is waiting at a station.'),
      shipTable(env, flying, 'Ships in flight', 'flying'),
    ],
  };
}

/** <summary>Things owned that earn nothing now.</summary> */
export function unusedPage(env: HqEnv): HqPage {
  const idle = assetsOf(env).filter(asset => asset.idle);
  const groups = IDLE_ORDER.map(kind => ({ kind, list: idle.filter(asset => asset.idle === kind) })).filter(group => group.list.length > 0);
  return {
    sub: 'Things you own that earn nothing right now',
    tiles: [tile('Not in use', plain(worthOf(idle)), shareText(env, worthOf(idle))), ...largest(groups, group => worthOf(group.list)).slice(0, 4).map(group => tile(group.kind, plain(worthOf(group.list)), count(group.list.length, 'entry', 'entries')))],
    charts: [sideBySide('unused', 'Worth by reason', groups.map(group => ({ label: group.kind, value: worthOf(group.list), color: HQ_COLOR.plain, note: 'worth' })), 'Everything you own is in use.')],
    tables: groups.length ? groups.map((group, index) => assetTable(env, `unused-${index}`, group.kind, group.list, [], 12)) : [assetTable(env, 'unused-none', 'Not in use', [], [], 12, 'Everything you own is in use.')],
  };
}

/** <summary>What production uses, how much of it is left and for how long.</summary> */
export function materialTable(env: HqEnv): HqTable {
  const used = Object.entries(env.usedPerHour).filter(([, perHour]) => perHour > 0);
  const rows = used.map(([id, perHour]) => {
    const held = Math.floor(env.state.resources[id] ?? 0);
    const elsewhere = sum(assetsOf(env).filter(asset => asset.item === id && asset.place !== env.homeId), asset => asset.units);
    const left = (held / perHour) * 3_600_000;
    return { left, cells: [link(env.good(id), GO.item(id)), num(held), num(perHour, plain(perHour)), left > 30 * 24 * 3_600_000 ? num(left, 'over 30 days') : { ...(left > 0 ? time(left) : num(0, 'None left')), color: left < 6 * 3_600_000 ? HQ_COLOR.warnText : undefined }, elsewhere > 0 ? num(elsewhere) : num(0, '–', HQ_COLOR.soft)] };
  }).sort((a, b) => a.left - b.left);
  return table('materials', 'Used by production', ['Material', 'In HQ', 'Used per hour', 'Lasts', 'Held elsewhere'], rows.map(row => row.cells), 'Production used nothing in the last 24 hours. What the refinery and the factory use shows here.', { limit: 12 });
}

/** <summary>Raw goods that feed production.</summary> */
export function materialsPage(env: HqEnv): HqPage {
  const lasts = Object.entries(env.usedPerHour).filter(([, perHour]) => perHour > 0).map(([id, perHour]) => ({ id, ms: ((env.state.resources[id] ?? 0) / perHour) * 3_600_000 })).sort((a, b) => a.ms - b.ms);
  const raw = assetsOf(env).filter(asset => asset.type === 'Ore and minerals');
  return {
    sub: 'Raw goods that feed production, by what it used in the last 24 hours',
    tiles: [
      tile('Runs out first', lasts[0] ? env.good(lasts[0].id) : '–', lasts[0] ? (lasts[0].ms > 0 ? `in ${span(lasts[0].ms)}` : 'none left') : undefined, HQ_COLOR.warnText, lasts[0] && GO.item(lasts[0].id)),
      tile('Materials in use', full(lasts.length)),
      tile('Ore and minerals', plain(worthOf(raw)), 'worth, wherever they are', undefined, GO.type('Ore and minerals')),
    ],
    charts: [sideBySide('material-hours', 'How long each one lasts, up to 3 days', lasts.slice(0, 14).map(({ id, ms }) => ({ label: env.good(id), value: Math.min(ms, 72 * 3_600_000), color: ms < 6 * 3_600_000 ? HQ_COLOR.warn : HQ_COLOR.plain, go: GO.item(id), note: 'left at this pace' })), lasts.length ? 'None left of anything production used in the last 24 hours.' : 'Production used nothing in the last 24 hours.', span)],
    tables: [materialTable(env), assetTable(env, 'raw', 'All ore and minerals', raw, ['Type'])],
  };
}

/** <summary>Everything at one place.</summary> */
export function placePage(env: HqEnv, id: string): HqPage | null {
  const list = assetsOf(env).filter(asset => asset.place === id);
  if (list.length === 0 && id !== IN_FLIGHT && !env.system(id)) return null;
  const top = largest(list, asset => asset.worth)[0];
  const idle = list.filter(asset => asset.idle);
  return {
    sub: id === IN_FLIGHT ? 'Everything you own between systems' : 'Everything you own here',
    links: id === IN_FLIGHT ? [] : [onMap(id)],
    tiles: [
      tile('Worth', plain(worthOf(list)), shareText(env, worthOf(list))),
      tile('Entries', full(list.length)),
      tile('Most valuable', top?.name ?? '–', top && `${plain(top.worth)} mk`, undefined, top?.go),
      tile('Not in use', plain(worthOf(idle)), undefined, undefined, ['unused']),
      ...(id === IN_FLIGHT ? [] : [tile('System', env.place(id), undefined, undefined, GO.system(env, id))]),
    ],
    charts: [sideBySide('place-types', 'Worth by type', byType(list).filter(type => type.value > 0), 'Nothing here now.')],
    tables: list.length ? ASSET_TYPES.filter(type => list.some(asset => asset.type === type.name)).map((type, index) => assetTable(env, `place-${index}`, type.name, list.filter(asset => asset.type === type.name), ['Where', 'Type'])) : [assetTable(env, 'place-none', 'Assets', [], [], 8, 'You own nothing here now.')],
  };
}

/** <summary>Everything of one type.</summary> */
export function typePage(env: HqEnv, id: string): HqPage | null {
  if (!ASSET_TYPES.some(type => type.name === id)) return null;
  const list = assetsOf(env).filter(asset => asset.type === id);
  const places = assetPlaces(env).map(entry => ({ place: entry.place, worth: worthOf(entry.list.filter(asset => asset.type === id)) })).filter(entry => entry.worth > 0);
  return {
    sub: 'Everything of this type, wherever it is',
    tiles: [
      tile('Worth', plain(worthOf(list)), shareText(env, worthOf(list))),
      tile('Kinds', full(new Set(list.map(asset => asset.item)).size), count(list.length, 'entry', 'entries')),
      tile('Places', full(places.length)),
      tile('Not in use', plain(worthOf(list.filter(asset => asset.idle))), undefined, undefined, ['unused']),
    ],
    charts: [sideBySide('type-places', 'Worth by place', largest(places, entry => entry.worth).slice(0, 14).map(entry => ({ label: placeName(env, entry.place), value: entry.worth, color: typeColor(id), go: GO.place(entry.place), note: 'worth' })), 'You own nothing of this type.')],
    tables: [assetTable(env, 'type-list', `All ${id.toLowerCase()}`, list, ['Type'], 20, 'You own nothing of this type.')],
  };
}

/** <summary>One kind of good, wherever it is and whatever it is used for.</summary> */
export function itemPage(env: HqEnv, id: string): HqPage | null {
  if (!RESOURCE_REGISTRY[id]) return null;
  const list = assetsOf(env).filter(asset => asset.item === id);
  const average = env.state.systems.market.prices[id] ?? 0;
  const known = env.systems.filter(system => system.stationId && env.charted(system.id));
  const sells = average > 0 ? known.map(system => ({ system, price: getLocalPrice(env.state, id, system.id) })).filter(entry => entry.price > 0) : [];
  const made = env.by[`m:${id}`] ?? 0;
  const sold = env.by[`g:${id}`] ?? 0;
  const usedPerHour = env.usedPerHour[id] ?? 0;
  const held = Math.floor(env.state.resources[id] ?? 0);
  const recipe = Object.values(MANUFACTURING_RECIPES).find(entry => (entry.outputs[id] ?? 0) > 0);
  const uses = Object.values(MANUFACTURING_RECIPES).filter(entry => (entry.inputs[id] ?? 0) > 0);
  const ores = Object.entries(ORE_YIELD_TABLE).filter(([, minerals]) => (minerals[id] ?? 0) > 0);
  const routes = env.routes.filter(route => route.resourceId === id);
  return {
    sub: 'Wherever it is, what it sells for and what uses it',
    tiles: [
      tile('You own', full(sum(list, asset => asset.units)), `${plain(worthOf(list))} mk`),
      tile('Average price', average > 0 ? price(average) : 'Not traded', average > 0 ? `${price(env.priceAtHq(id))} at HQ` : undefined),
      ...(usedPerHour > 0 ? [tile('Used per hour', plain(usedPerHour), `HQ stock lasts ${span((held / usedPerHour) * 3_600_000)}`)] : []),
      ...(made > 0 ? [tile('Made', full(made), 'in this period')] : []),
      ...(sold > 0 ? [tile('Sold', plain(sold), 'Marks in this period')] : []),
    ],
    charts: [
      ...(made > 0 ? [columnChart('item-made', 'Made over time', overTime(env, [{ label: 'units', color: HQ_COLOR.industry, of: bucket => bucket.by?.[`m:${id}`] ?? 0 }], true), '')] : []),
      ...(sells.length > 1 ? [sideBySide('item-prices', 'Price at the stations you know', largest(sells, entry => entry.price).filter((_, index, all) => index < 7 || index >= all.length - 7).map(entry => ({ label: entry.system.name, value: entry.price, color: entry.price >= average ? HQ_COLOR.trade : HQ_COLOR.plain, go: GO.station(entry.system.id), note: `${signedPercent(entry.price / average - 1)} from average` })), '', price)] : []),
    ],
    tables: [
      assetTable(env, 'item-where', 'Where it is', list, ['Type'], 15, 'You own none of it.'),
      ...(sells.length ? [table('item-stations', 'Prices at stations', ['Station', 'Price here', 'From average'], largest(sells, entry => entry.price).map(entry => [link(entry.system.name, GO.station(entry.system.id)), num(entry.price, price(entry.price)), num(entry.price / average - 1, signedPercent(entry.price / average - 1), entry.price >= average ? HQ_COLOR.goodText : HQ_COLOR.warnText)]), '', { limit: 10 })] : []),
      ...(recipe ? [table('item-recipe', 'Made from', ['Material', 'For each', 'In HQ'], Object.entries(recipe.inputs).map(([input, amount]) => [link(env.good(input), GO.item(input)), num(amount / recipe.outputs[id]), num(Math.floor(env.state.resources[input] ?? 0))]), '')] : []),
      ...(ores.length ? [table('item-ores', 'Refined from', ['Ore', 'In HQ'], ores.map(([ore]) => [link(env.good(ore), GO.item(ore)), num(Math.floor(env.state.resources[ore] ?? 0))]), '')] : []),
      ...(uses.length ? [table('item-uses', 'Used to make', ['Item', 'For each'], uses.map(entry => { const output = Object.keys(entry.outputs)[0]; return [RESOURCE_REGISTRY[output] ? link(entry.name, GO.item(output)) : word(entry.name), num(entry.inputs[id] / Math.max(1, entry.outputs[output] ?? 1))]; }), '', { limit: 10 })] : []),
      ...(routes.length ? [table('item-routes', 'Routes that carry it', ['Route', 'From', 'To'], routes.map(route => [link(route.name, GO.route(route.id)), systemCell(env, route.fromSystemId), systemCell(env, route.toSystemId)]), '')] : []),
    ],
  };
}
