import type { MarketGroup } from '@/game/selectors/market';
import { marketGroupOf, selectMarketListings } from '@/game/selectors/market';
import { HULL_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';
import { POST_NET_WORTH_SHARE, POST_TIERS, postTier } from '@/game/systems/factions/posts';
import type { HqEnv } from '@/ui/features/hq/model/env';
import { full, percent, plain, price } from '@/ui/features/hq/model/format';
import { GO } from '@/ui/features/hq/model/paths';
import { gauge, isk, largest, link, num, sum, table, word } from '@/ui/features/hq/model/parts';
import { HQ_COLOR, type HqPath, type HqTable } from '@/ui/features/hq/model/types';

/** <summary>The types assets are grouped by, each with its colour.</summary> */
export const ASSET_TYPES = [
  { name: 'Ships', color: '#3987e5' }, { name: 'Posts', color: '#d95926' }, { name: 'Components', color: '#199e70' },
  { name: 'Modules', color: '#c98500' }, { name: 'Ore and minerals', color: '#9085e9' }, { name: 'Research cores', color: '#d55181' },
] as const;
/** <summary>The name of an asset type.</summary> */
export type AssetType = (typeof ASSET_TYPES)[number]['name'];

/** <summary>Where assets are while they fly between systems.</summary> */
export const IN_FLIGHT = 'flight';

/** <summary>Why something the corporation owns earns nothing now.</summary> */
export type IdleKind = 'Goods production does not use' | 'Waiting at stations' | 'Spare modules' | 'Ships in the hangar' | 'Ships without a fleet' | 'Damaged posts';

/** <summary>One line of what the corporation owns: what, where, how many, what it is worth and what it is doing.</summary> */
export interface Asset {
  item: string;
  name: string;
  go: HqPath;
  type: AssetType;
  /** <summary>A system id, or "flight".</summary> */
  place: string;
  units: number;
  worth: number;
  state: string;
  idle?: IdleKind;
}

const TYPE_OF: Record<MarketGroup, AssetType> = { ores: 'Ore and minerals', minerals: 'Ore and minerals', parts: 'Components', modules: 'Modules', datacores: 'Research cores', hulls: 'Ships' };

/** <summary>The type a good belongs to.</summary> */
export function assetTypeOf(resourceId: string): AssetType {
  const group = marketGroupOf(resourceId);
  return group ? TYPE_OF[group] : 'Components';
}

/** <summary>The colour of an asset type.</summary> */
export function typeColor(type: string): string {
  return ASSET_TYPES.find(entry => entry.name === type)?.color ?? HQ_COLOR.plain;
}

function listAssets(env: HqEnv): Asset[] {
  const { state } = env;
  const prices = state.systems.market.prices;
  const list: Asset[] = [];
  const add = (item: string, place: string, units: number, each: number, state: string, more: Partial<Asset> = {}) => {
    if (units <= 0) return;
    list.push({ item, name: env.good(item), go: GO.item(item), type: assetTypeOf(item), place, units, worth: units * each, state, ...more });
  };
  const home = env.homeId;

  for (const listing of selectMarketListings(state)) {
    const type = assetTypeOf(listing.resourceId);
    const idle: IdleKind | undefined = type === 'Ships' ? 'Ships in the hangar' : type === 'Modules' ? 'Spare modules'
      : listing.autoSell || type === 'Research cores' || (env.usedPerHour[listing.resourceId] ?? 0) > 0 ? undefined : 'Goods production does not use';
    add(listing.resourceId, home, listing.stock, listing.unitPrice, listing.autoSell ? 'Sells by itself' : type === 'Ships' ? 'In the hangar' : type === 'Modules' ? 'Spare' : 'In stock', { idle });
  }
  for (const job of state.systems.reprocessing.queue) add(job.oreId, home, job.amount, env.priceAtHq(job.oreId), 'In the refinery');
  for (const job of state.systems.manufacturing.queue) {
    const recipe = MANUFACTURING_RECIPES[job.recipeId];
    for (const [id, amount] of Object.entries(recipe?.inputs ?? {})) add(id, home, amount * job.quantity, env.priceAtHq(id), `Being made into ${recipe.name}`);
  }
  for (const [systemId, lots] of Object.entries(state.systems.market.stationGoods ?? {})) {
    for (const [id, lot] of Object.entries(lots)) add(id, systemId, lot.units, prices[id] ?? 0, 'Waiting at the station', { idle: 'Waiting at stations' });
  }
  for (const shipment of state.systems.market.shipments ?? []) {
    for (const [id, lot] of Object.entries(shipment.goods)) add(id, IN_FLIGHT, lot.units, prices[id] ?? 0, `Courier to ${env.place(shipment.toSystemId)}`);
  }
  for (const fleet of env.fleets) {
    const place = fleet.fleetOrder || fleet.awayUntil ? IN_FLIGHT : fleet.currentSystemId;
    for (const [id, lot] of Object.entries(fleet.freight?.cargo ?? {})) add(id, place, lot.units, prices[id] ?? 0, `Aboard ${fleet.name}`);
    for (const route of env.routes) if (route.fleetId === fleet.id) add(route.resourceId, place, route.inTransit, prices[route.resourceId] ?? 0, `Aboard ${fleet.name}`);
    for (const [id, units] of Object.entries(fleet.cargoHold ?? {})) add(id, place, units, env.priceAtHq(id), `Aboard ${fleet.name}`);
    for (const wing of fleet.wings ?? []) {
      const away = wing.shipIds.some(shipId => env.ship(shipId)?.fleetOrder);
      for (const [id, units] of Object.entries(wing.cargoHold ?? {})) add(id, away ? IN_FLIGHT : place, units, env.priceAtHq(id), `Aboard ${wing.name}`);
    }
  }
  for (const route of env.routes) if (!env.fleet(route.fleetId)) add(route.resourceId, IN_FLIGHT, route.inTransit, prices[route.resourceId] ?? 0, `Cargo of ${route.name}`);
  for (const ship of env.ships) {
    const fleet = ship.fleetId ? env.fleet(ship.fleetId) : undefined;
    const place = ship.fleetOrder || fleet?.fleetOrder || fleet?.awayUntil ? IN_FLIGHT : ship.systemId;
    const name = env.shipNames.get(ship.id) ?? 'Ship';
    const hull = HULL_DEFINITIONS[ship.shipDefinitionId];
    if (hull) add(hull.resourceId, place, 1, env.priceAtHq(hull.resourceId), fleet ? `In ${fleet.name}` : 'Without a fleet', { name, go: GO.ship(env, ship), type: 'Ships', idle: fleet ? undefined : 'Ships without a fleet' });
    const modules = new Map<string, number>();
    for (const id of [...ship.fittedModules.high, ...ship.fittedModules.mid, ...ship.fittedModules.low]) modules.set(id, (modules.get(id) ?? 0) + 1);
    for (const [id, units] of modules) add(id, place, units, env.priceAtHq(id), `Fitted to ${name}`);
  }
  for (const post of Object.values(state.systems.factions.outposts ?? {})) {
    let cost = 0;
    for (const tier of [1, 2, 3] as const) if (tier <= postTier(post)) for (const [id, amount] of Object.entries(POST_TIERS[tier].cost)) cost += amount * (id === 'credits' ? 1 : prices[id] ?? 0);
    list.push({ item: `post-${post.systemId}`, name: post.name, go: GO.system(env, post.systemId), type: 'Posts', place: post.systemId, units: 1, worth: cost * POST_NET_WORTH_SHARE, state: post.damagedAt ? 'Damaged' : 'Working', idle: post.damagedAt ? 'Damaged posts' : undefined });
    for (const [id, stash] of Object.entries(post.storage ?? {})) add(id, post.systemId, stash.units, prices[id] ?? 0, 'In post storage');
  }
  return list;
}

/** <summary>Everything the corporation owns, each entry with its place. Their worth and the cash held, less loans, make up net worth.</summary> */
export function assetsOf(env: HqEnv): readonly Asset[] {
  return env.once('assets', () => listAssets(env));
}

/** <summary>What all assets are worth.</summary> */
export function assetTotal(env: HqEnv): number {
  return env.once('assetTotal', () => sum(assetsOf(env), asset => asset.worth));
}

/** <summary>The name of a place assets are at.</summary> */
export function placeName(env: HqEnv, place: string): string {
  return place === IN_FLIGHT ? 'In flight' : env.place(place);
}

/** <summary>Every place with assets, the most valuable first.</summary> */
export function assetPlaces(env: HqEnv): ReadonlyArray<{ place: string; list: Asset[]; worth: number }> {
  return env.once('places', () => {
    const places = new Map<string, Asset[]>();
    for (const asset of assetsOf(env)) places.set(asset.place, [...(places.get(asset.place) ?? []), asset]);
    return largest([...places].map(([place, list]) => ({ place, list, worth: sum(list, asset => asset.worth) })), entry => entry.worth);
  });
}

/** <summary>A table of assets, the most valuable first.</summary>
 * <param name="hide">Columns left out because every row would say the same.</param> */
export function assetTable(env: HqEnv, id: string, title: string, list: readonly Asset[], hide: ReadonlyArray<'Where' | 'Type'> = [], limit = 15, empty = 'Nothing here yet. Goods, ships and posts are listed as soon as you own them.'): HqTable {
  const total = assetTotal(env);
  const columns = ['Item', 'Where', 'Type', 'Units', 'Price each', 'Worth', 'Share of all', 'State'].filter(column => !(hide as readonly string[]).includes(column));
  const rows = largest(list, asset => asset.worth).map(asset => [
    link(asset.name, asset.go),
    ...(hide.includes('Where') ? [] : [link(placeName(env, asset.place), GO.place(asset.place))]),
    ...(hide.includes('Type') ? [] : [link(asset.type, GO.type(asset.type))]),
    num(asset.units, asset.units < 10 && !Number.isInteger(asset.units) ? asset.units.toFixed(1) : full(asset.units)),
    num(asset.worth / asset.units, price(asset.worth / asset.units)),
    isk(asset.worth),
    gauge(total > 0 ? asset.worth / total : 0, HQ_COLOR.plain, total > 0 && asset.worth / total < 0.005 ? 'under 1%' : undefined),
    word(asset.state, asset.idle === 'Damaged posts' ? HQ_COLOR.warnText : undefined),
  ]);
  return table(id, title, columns, rows, empty, { limit, value: rows.length > 0 ? `${plain(sum(list, asset => asset.worth))} mk` : undefined });
}

/** <summary>Places against types, with what each cell is worth.</summary> */
export function placeTable(env: HqEnv): HqTable {
  const used = ASSET_TYPES.filter(type => assetsOf(env).some(asset => asset.type === type.name));
  const rows = assetPlaces(env).map(entry => [
    link(placeName(env, entry.place), GO.place(entry.place)),
    ...used.map(type => {
      const worth = sum(entry.list.filter(asset => asset.type === type.name), asset => asset.worth);
      return worth > 0 ? isk(worth) : num(0, '–', HQ_COLOR.soft);
    }),
    isk(entry.worth),
    gauge(assetTotal(env) > 0 ? entry.worth / assetTotal(env) : 0, HQ_COLOR.plain),
  ]);
  return table('places', 'Every place', ['Place', ...used.map(type => type.name), 'Total', 'Share'], rows, 'You own nothing yet.', { limit: 15 });
}

/** <summary>A share of all assets in words.</summary> */
export function shareText(env: HqEnv, worth: number): string {
  return `${percent(assetTotal(env) > 0 ? worth / assetTotal(env) : 0)} of all assets`;
}
