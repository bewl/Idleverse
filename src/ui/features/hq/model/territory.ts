import { SPACE_NAME } from '@/game/words';
import type { StarSystem } from '@/types/galaxy.types';
import type { OutpostState } from '@/types/faction.types';
import { FOCUS_DEFINITIONS } from '@/game/focus/focus.config';
import { starCharts } from '@/game/paths/charts';
import { openChains } from '@/game/paths/chains';
import { branchOpen, CHARTER_BRANCHES, charterOf, chartersOf, influenceIn, MAX_CHARTERS, maxPoints, planPoints, pointCost, QUIET_RULES } from '@/game/paths/charters';
import { openExpeditions } from '@/game/paths/expeditions';
import { holderOf, hopsFrom, regionMap, regionName } from '@/game/paths/places';
import { beltPoolIn, beltRespawnAtIn } from '@/game/systems/mining/beltKeys';
import { ORE_BELTS } from '@/game/systems/mining/mining.config';
import { findText, reportTitle } from '@/game/selectors/surveyText';
import { ANOMALY_LABEL, visibleAnomalies } from '@/game/selectors/system';
import { FACTION_DEFINITIONS } from '@/game/systems/factions/faction.config';
import { POST_STORAGE_M3, POST_TIERS, postGuards, postSlots, postStorageUsedM3, postTier } from '@/game/systems/factions/posts';
import { getSystemBeltIds } from '@/game/galaxy/galaxy.gen';
import { assetPlaces, assetsOf, assetTable } from '@/ui/features/hq/model/assets';
import type { HqEnv } from '@/ui/features/hq/model/env';
import { fleetNowTable } from '@/ui/features/hq/model/fleets';
import { clock, count, full, percent, plain, signed, span } from '@/ui/features/hq/model/format';
import { GO, onMap } from '@/ui/features/hq/model/paths';
import { fleetCell, gauge, isk, largest, link, none, num, sideBySide, sum, systemCell, table, tile, time, when, word } from '@/ui/features/hq/model/parts';
import { regionShapes } from '@/ui/features/hq/model/regionShapes';
import { runsIn, runsTable } from '@/ui/features/hq/model/runs';
import { routeTable } from '@/ui/features/hq/model/trade';
import { HQ_COLOR, type HqMap, type HqPage, type HqTable, type HqTipLine } from '@/ui/features/hq/model/types';

const SECURITY = SPACE_NAME;
const SECURITY_RANK = { highsec: 0, lowsec: 1, nullsec: 2 } as const;
const WEEK = 'in 7 days';

/** <summary>What the corporation has and does in one region.</summary> */
export interface RegionStanding {
  index: number;
  name: string;
  systems: readonly StarSystem[];
  known: number;
  posts: OutpostState[];
  influence: number;
  gained: number;
  /** <summary>Marks earned there in the last seven days.</summary> */
  income: number;
  worth: number;
  charter: boolean;
}

const postsOf = (env: HqEnv): OutpostState[] => Object.values(env.state.systems.factions.outposts ?? {});
const hopsOf = (env: HqEnv): ReadonlyMap<string, number> => hopsFrom(env.state.galaxy.seed, env.homeId);

/** <summary>Every region, the ones the corporation is most active in first.</summary> */
export function regionStandings(env: HqEnv): RegionStanding[] {
  return env.once('regions', () => {
    const worth = new Map(assetPlaces(env).map(entry => [entry.place, entry.worth]));
    const list = [...regionMap(env.state.galaxy.seed)].map(([index, systems]): RegionStanding => ({
      index, name: regionName(env.state.galaxy.seed, index), systems, known: systems.filter(system => env.charted(system.id)).length,
      posts: postsOf(env).filter(post => env.system(post.systemId)?.regionIndex === index),
      influence: influenceIn(env.state, index), gained: env.byWeek[`i:${index}`] ?? 0,
      income: sum(systems, system => env.byWeek[`y:${system.id}`] ?? 0), worth: sum(systems, system => worth.get(system.id) ?? 0), charter: charterOf(env.state, index) !== null,
    }));
    return list.sort((a, b) => Number(b.charter) - Number(a.charter) || b.influence - a.influence || b.income - a.income || b.known - a.known || a.index - b.index);
  });
}

function mix(share: number): string {
  const strength = Math.max(0, Math.min(1, share));
  const [from, to] = [[19, 28, 47], [14, 116, 144]];
  return `rgb(${from.map((value, index) => Math.round(value + (to[index] - value) * strength)).join(',')})`;
}

/** <summary>The regions as a map, shaded by influence, with the systems the corporation knows.</summary>
 * <param name="region">The region to bring forward; the others fade.</param> */
export function regionMapOf(env: HqEnv, region: number | null = null): HqMap {
  const shapes = regionShapes(env.state.galaxy.seed);
  const regions = regionStandings(env);
  const most = Math.max(1, ...regions.map(entry => entry.influence));
  const worth = new Map(assetPlaces(env).map(entry => [entry.place, entry.worth]));
  const posts = new Map(postsOf(env).map(post => [post.systemId, post]));
  const fleets = new Map<string, string[]>();
  for (const fleet of env.fleets) fleets.set(fleet.currentSystemId, [...(fleets.get(fleet.currentSystemId) ?? []), fleet.name]);
  const known = env.systems.filter(system => env.charted(system.id) && (region === null || system.regionIndex === region)).length;
  const plainDot = known > 300 ? { color: '#5f7896', size: 0.3 } : { color: '#cbd5e1', size: 0.4 };
  const dot = (system: StarSystem) => {
    const post = posts.get(system.id);
    if (system.id === env.homeId) return { color: HQ_COLOR.active, size: 1.1, tag: 'HQ' };
    if (post) return { color: post.damagedAt ? HQ_COLOR.warn : HQ_COLOR.good, size: 0.95, tag: '' };
    if (fleets.has(system.id)) return { color: '#a5f3fc', size: 0.8, tag: '' };
    return { ...plainDot, tag: '' };
  };
  return {
    outlineFrom: 0.4,
    width: shapes.width,
    height: shapes.height,
    regions: regions.map(entry => {
      const spots = entry.systems.map(shapes.place);
      const lines: HqTipLine[] = [
        { value: full(entry.influence), label: 'influence held' }, { value: `${entry.known} of ${entry.systems.length}`, label: 'systems known' },
        ...(entry.income ? [{ value: signed(entry.income), label: `net marks ${WEEK}` }] : []), ...(entry.posts.length ? [{ value: full(entry.posts.length), label: 'posts' }] : []),
      ];
      return {
        index: entry.index, name: entry.name, label: entry.charter ? 'chartered' : entry.influence >= 1 ? `${full(entry.influence)} influence` : `${entry.known} known`,
        path: shapes.paths.get(entry.index) ?? '', x: sum(spots, spot => spot.x) / Math.max(1, spots.length), y: sum(spots, spot => spot.y) / Math.max(1, spots.length),
        fill: mix(entry.influence / most), named: entry.known > 0 || entry.index === region, faded: region !== null && region !== entry.index, lines, go: GO.region(entry.index),
      };
    }),
    systems: env.systems.filter(system => env.charted(system.id)).map(system => {
      const lines: HqTipLine[] = [
        { value: SECURITY[system.security], label: 'security' }, ...(fleets.get(system.id) ?? []).slice(0, 3).map(name => ({ value: name, label: 'is here' })),
        ...(posts.has(system.id) ? [{ value: posts.get(system.id)?.name ?? '', label: 'post' }] : []), ...(worth.has(system.id) ? [{ value: plain(worth.get(system.id) ?? 0), label: 'Marks of assets' }] : []),
      ];
      return { id: system.id, name: system.name, ...shapes.place(system), ...dot(system), faded: region !== null && system.regionIndex !== region, lines, go: GO.system(env, system.id) };
    }).sort((a, b) => a.size - b.size),
    key: [
      { label: 'HQ', color: HQ_COLOR.active }, { label: 'Post', color: HQ_COLOR.good }, { label: 'Fleet', color: '#a5f3fc' }, { label: 'Known system', color: plainDot.color },
      { label: 'Most influence', color: mix(1) }, { label: 'None', color: mix(0) },
    ],
  };
}

function regionTable(env: HqEnv): HqTable {
  return table('regions', 'Every region', ['Region', 'Influence held', 'Gained in 7 days', 'Systems known', 'Posts', 'Assets', 'Net marks in 7 days', 'Charter'], regionStandings(env).map(entry => {
    const charter = charterOf(env.state, entry.index);
    return [
      link(entry.name, GO.region(entry.index)), num(entry.influence), num(entry.gained, signed(entry.gained)), gauge(entry.known / Math.max(1, entry.systems.length), HQ_COLOR.plain, `${entry.known} of ${entry.systems.length}`),
      num(entry.posts.length), isk(entry.worth), isk(entry.income, true), charter ? word(`${planPoints(charter.plan)} of ${charter.points} points used`, HQ_COLOR.goodText) : none('None'),
    ];
  }), '', { limit: 10 });
}

/** <summary>The corporation's reach on a map.</summary> */
export function territoryPage(env: HqEnv): HqPage {
  const regions = regionStandings(env);
  const active = regions.filter(entry => entry.known > 0);
  const known = sum(regions, entry => entry.known);
  const posts = postsOf(env);
  const top = largest(regions, entry => entry.income)[0];
  return {
    sub: 'Where you are, where you earn and where you have a say',
    links: [onMap(env.homeId)],
    tiles: [
      tile('Regions reached', `${active.length} of ${regions.length}`),
      tile('Systems known', `${full(known)} of ${full(env.systems.length)}`, percent(known / Math.max(1, env.systems.length)), undefined, ['systems']),
      tile('Posts', `${posts.length} of ${postSlots(env.state)}`, posts.some(post => post.damagedAt) ? `${posts.filter(post => post.damagedAt).length} damaged` : undefined, HQ_COLOR.warnText, ['posts']),
      tile('Influence held', full(sum(regions, entry => entry.influence)), `${signed(sum(regions, entry => entry.gained))} ${WEEK}`, undefined, ['influence']),
      tile('Most net marks in', top && top.income > 0 ? top.name : '–', top && top.income > 0 ? `${signed(top.income)} ${WEEK}` : undefined, undefined, top && top.income > 0 ? GO.region(top.index) : undefined),
    ],
    map: regionMapOf(env),
    charts: [sideBySide('region-income', 'Net marks by region in 7 days', largest(regions, entry => entry.income).filter(entry => entry.income > 0).slice(0, 12).map(entry => ({ label: entry.name, value: entry.income, color: HQ_COLOR.influence, go: GO.region(entry.index), note: 'net marks' })), 'No marks tied to a system in the last 7 days.')],
    tables: [regionTable(env)],
  };
}

/** <summary>Influence held and gained by region.</summary> */
export function influencePage(env: HqEnv): HqPage {
  const regions = regionStandings(env);
  const held = regions.filter(entry => entry.influence >= 1 || entry.gained >= 1);
  const charters = chartersOf(env.state);
  const next = regions.map(entry => ({ entry, charter: charterOf(env.state, entry.index) })).filter(item => !item.charter || item.charter.points < maxPoints(item.charter)).map(({ entry, charter }) => ({ entry, need: pointCost(charter?.points ?? 0).influence })).filter(item => item.entry.influence > 0).sort((a, b) => b.entry.influence / b.need - a.entry.influence / a.need)[0];
  return {
    sub: 'Influence is earned by what you do in a region and buys charter points there',
    tiles: [
      tile('Held', full(sum(regions, entry => entry.influence)), `in ${count(held.length, 'region')}`),
      tile('Gained', signed(sum(regions, entry => entry.gained)), WEEK),
      tile('Closest to a point', next ? next.entry.name : '–', next ? `${full(next.entry.influence)} held, a point costs ${next.need}` : undefined, undefined, next && GO.region(next.entry.index)),
      tile('Charters', `${charters.length} of ${MAX_CHARTERS}`, undefined, undefined, ['charter']),
    ],
    charts: [
      sideBySide('influence-held', 'Influence held', held.slice(0, 12).map(entry => ({ label: entry.name, value: entry.influence, color: HQ_COLOR.influence, go: GO.region(entry.index), note: 'held' })), 'No influence yet. Fights, finds, deliveries and posts bring it.', full),
      sideBySide('influence-gained', 'Gained in 7 days', held.slice(0, 12).map(entry => ({ label: entry.name, value: entry.gained, color: HQ_COLOR.influence, go: GO.region(entry.index), note: 'gained' })), 'No influence gained in the last 7 days.', full),
    ],
    tables: [regionTable(env)],
  };
}

function systemTable(env: HqEnv, systems: readonly StarSystem[], title: string, region = true): HqTable {
  const hops = hopsOf(env);
  const worth = new Map(assetPlaces(env).map(entry => [entry.place, entry.worth]));
  const sorted = [...systems].sort((a, b) => (hops.get(a.id) ?? 9999) - (hops.get(b.id) ?? 9999));
  return table('systems', title, ['System', ...(region ? ['Region'] : []), 'Security', 'Held by', 'Jumps from HQ', 'Signals', 'Your fleets', 'Your assets', 'Net marks in 7 days'], sorted.map(system => {
    const holder = holderOf(env.state, system);
    const here = env.fleets.filter(fleet => fleet.currentSystemId === system.id);
    return [
      link(system.name, GO.system(env, system.id)), ...(region ? [link(regionName(env.state.galaxy.seed, system.regionIndex), GO.region(system.regionIndex))] : []),
      { ...word(SECURITY[system.security]), sort: SECURITY_RANK[system.security] }, holder ? word(FACTION_DEFINITIONS[holder].shortName) : none('Nobody'), hops.has(system.id) ? num(hops.get(system.id) ?? 0) : none(),
      num(visibleAnomalies(env.state, system.id).filter(site => site.revealed).length), here.length === 1 ? link(here[0].name, GO.fleet(here[0].id)) : num(here.length), isk(worth.get(system.id) ?? 0), isk(env.byWeek[`y:${system.id}`] ?? 0, true),
    ];
  }), 'No systems known here yet. Fly a fleet there to chart them.', { limit: 20 });
}

/** <summary>Every charted system.</summary> */
export function systemsPage(env: HqEnv): HqPage {
  const known = env.systems.filter(system => env.charted(system.id));
  const kinds = (['highsec', 'lowsec', 'nullsec'] as const).map(kind => ({ kind, all: env.systems.filter(system => system.security === kind).length, known: known.filter(system => system.security === kind).length }));
  const hops = hopsOf(env);
  const farthest = largest(known.filter(system => hops.has(system.id)), system => hops.get(system.id) ?? 0)[0];
  return {
    sub: 'Every system you or your fleets have been to',
    tiles: [
      tile('Known', `${full(known.length)} of ${full(env.systems.length)}`),
      ...kinds.map(entry => tile(SECURITY[entry.kind], `${full(entry.known)} of ${full(entry.all)}`)),
      tile('Farthest from HQ', farthest ? farthest.name : '–', farthest ? count(hops.get(farthest.id) ?? 0, 'jump') : undefined, undefined, farthest && GO.system(env, farthest.id)),
    ],
    charts: [sideBySide('systems-known', 'Share of systems known', kinds.map(entry => ({ label: SECURITY[entry.kind], value: entry.all ? (entry.known / entry.all) * 100 : 0, color: HQ_COLOR.plain, note: `${entry.known} of ${entry.all}` })), '', value => `${value < 10 ? value.toFixed(1) : Math.round(value)}%`)],
    tables: [systemTable(env, known, 'Every known system')],
  };
}

/** <summary>Every post.</summary> */
export function postsPage(env: HqEnv): HqPage {
  const posts = postsOf(env);
  const working = posts.filter(post => !post.damagedAt);
  const room = sum(posts, post => POST_STORAGE_M3[postTier(post)]);
  const used = sum(posts, postStorageUsedM3);
  const worth = sum(assetsOf(env).filter(asset => asset.type === 'Posts'), asset => asset.worth);
  return {
    sub: 'Relays, depots and outposts of your own',
    tiles: [
      tile('Posts', `${posts.length} of ${postSlots(env.state)}`, 'one for each step of the Posts licence'),
      tile('Working', `${working.length} of ${posts.length}`, posts.length > working.length ? `${posts.length - working.length} damaged` : undefined, HQ_COLOR.warnText),
      tile('Storage used', room > 0 ? percent(used / room) : '–', room > 0 ? `${plain(used)} of ${plain(room)} m³` : undefined),
      tile('Count for', plain(worth), 'in net worth', undefined, GO.type('Posts')),
    ],
    tables: [table('posts', 'Every post', ['Post', 'Region', 'Kind', 'Security', 'State', 'Storage used', 'Guarded by', 'Built', 'Count for'], posts.map(post => {
      const system = env.system(post.systemId);
      const space = POST_STORAGE_M3[postTier(post)];
      const guards = postGuards(env.state, post.systemId);
      return [
        link(post.name, GO.system(env, post.systemId)), system ? link(regionName(env.state.galaxy.seed, system.regionIndex), GO.region(system.regionIndex)) : none(), word(POST_TIERS[postTier(post)].name), word(system ? SECURITY[system.security] : '–'),
        word(post.damagedAt ? 'Damaged' : 'Working', post.damagedAt ? HQ_COLOR.warnText : HQ_COLOR.goodText), gauge(space > 0 ? postStorageUsedM3(post) / space : null, HQ_COLOR.plain), guards > 0 ? word(count(guards, 'fleet')) : none('Nobody'), when(env, post.builtAt),
        isk(sum(assetsOf(env).filter(asset => asset.type === 'Posts' && asset.place === post.systemId), asset => asset.worth)),
      ];
    }), 'No posts yet. They need the Posts licence and are anchored from a system on the galaxy map.')],
  };
}

function charterTables(env: HqEnv, index: number): HqTable[] {
  const charter = charterOf(env.state, index);
  const name = regionName(env.state.galaxy.seed, index);
  const steps = CHARTER_BRANCHES.map(branch => {
    const taken = charter?.plan.steps[branch.id] ?? 0;
    const open = branchOpen(env.state, branch.id);
    return table(`charter-${index}-${branch.id}`, `${name}: ${branch.name}`, ['Step', 'What it gives', 'What it costs', 'State'], branch.steps.map((step, at) => [
      word(`${at + 1}. ${step.name}`), word(step.gives), step.costs ? word(step.costs) : none('Nothing'),
      at < taken ? word('Taken', HQ_COLOR.goodText) : open && at === taken ? word('Next', HQ_COLOR.activeText) : word(open ? 'Later' : `Needs ${FOCUS_DEFINITIONS[branch.focus].name} rank 5`, HQ_COLOR.soft),
    ]), '', { value: `${taken} of ${branch.steps.length}` });
  });
  const quiet = table(`charter-${index}-quiet`, `${name}: quiet rules`, ['Rule', 'What it gives', 'What it costs', 'State'], QUIET_RULES.map(rule => [word(rule.name), word(rule.gives), word(rule.costs), charter?.plan.quiet.includes(rule.id) ? word('On', HQ_COLOR.goodText) : word('Off', HQ_COLOR.soft)]), '');
  return [...steps, quiet];
}

/** <summary>The charters the corporation holds and what their points do.</summary> */
export function charterPage(env: HqEnv): HqPage {
  const charters = chartersOf(env.state);
  const home = env.system(env.homeId)?.regionIndex ?? 0;
  const first = regionStandings(env).find(entry => entry.posts.some(post => postTier(post) === 3))?.index ?? home;
  return {
    sub: 'A charter lets you set the rules of a region',
    links: [{ label: 'Open Paths', to: { panel: 'paths' } }],
    tiles: [
      tile('Charters', `${charters.length} of ${MAX_CHARTERS}`),
      tile('Points bought', full(sum(charters, charter => charter.points)), `${full(sum(charters, charter => planPoints(charter.plan)))} in use`),
      tile('Capital', charters.find(charter => charter.capital) ? regionName(env.state.galaxy.seed, charters.find(charter => charter.capital)?.regionIndex ?? 0) : 'None'),
    ],
    tables: [
      table('charters', 'Your charters', ['Region', 'Seat', 'Points used', 'Most points', 'Influence held', 'Next point costs', 'New plan starts in', 'Since'], charters.map(charter => {
        const cost = pointCost(charter.points);
        return [
          link(regionName(env.state.galaxy.seed, charter.regionIndex), GO.region(charter.regionIndex)), systemCell(env, charter.systemId), gauge(planPoints(charter.plan) / Math.max(1, charter.points), HQ_COLOR.influence, `${planPoints(charter.plan)} of ${charter.points}`), num(maxPoints(charter)),
          num(influenceIn(env.state, charter.regionIndex)), charter.points < maxPoints(charter) ? word(`${cost.influence} influence and ${plain(cost.credits)}`) : none('Full'), charter.next ? time(charter.next.at - env.now) : none(), when(env, charter.openedAt),
        ];
      }), 'No charters yet. A region needs a working Outpost of yours, and influence earned there.'),
      ...(charters.length ? charters.flatMap(charter => charterTables(env, charter.regionIndex)) : charterTables(env, first)),
    ],
  };
}

/** <summary>What scouting has found.</summary> */
export function discoveriesPage(env: HqEnv): HqPage {
  const { discoveries } = env.state.systems.fleet;
  const lootWorth = (loot: Record<string, number> | undefined) => sum(Object.entries(loot ?? {}), ([id, units]) => units * env.priceAtHq(id));
  const worked = discoveries.filter(entry => entry.fleetId !== undefined);
  const workedSites = new Set(worked.map(entry => entry.id.replace(/^work-/, '')));
  const finds = discoveries.filter(entry => entry.fleetId !== undefined || !workedSites.has(entry.id.replace(/^disc-/, '')));
  const sites = env.systems.filter(system => env.charted(system.id)).flatMap(system => visibleAnomalies(env.state, system.id).filter(site => site.revealed).map(site => ({ system, site })));
  const charts = starCharts(env.state);
  const chains = openChains(env.state);
  const trips = openExpeditions(env.state);
  const kinds = largest([...new Set(worked.map(entry => entry.anomalyType))].map(kind => ({ kind, worth: sum(worked.filter(entry => entry.anomalyType === kind), entry => (entry.credits ?? 0) + lootWorth(entry.loot)) })), entry => entry.worth);
  return {
    sub: 'Sites, star charts and expeditions',
    tiles: [
      tile('Sites worked', full(worked.length), 'on record'),
      tile('Brought in', plain(sum(worked, entry => (entry.credits ?? 0) + lootWorth(entry.loot))), 'Marks and goods at today’s prices', undefined, GO.source('exploration')),
      tile('Sites found, not worked', full(sites.length)),
      tile('Star charts', full(charts.length), 'constellations with charting begun'),
      tile('Expeditions out', full(trips.length), trips[0] ? `next back ${clock(Math.min(...trips.map(trip => trip.returnsAt)), env.now)}` : undefined),
    ],
    charts: [sideBySide('find-kinds', 'What each kind of site brought in', kinds.map(entry => ({ label: ANOMALY_LABEL[entry.kind], value: entry.worth, color: HQ_COLOR.exploration, note: 'worth' })), 'No sites worked yet. Surveying fleets find and work them.')],
    tables: [
      table('open-sites', 'Sites found and not worked', ['Site', 'Kind', 'Where', 'Security', 'Jumps from HQ'], sites.map(({ system, site }) => [word(site.name), word(ANOMALY_LABEL[site.type]), systemCell(env, system.id), word(SECURITY[system.security]), num(hopsOf(env).get(system.id) ?? 0)]), 'No open sites in the systems you know.', { limit: 10 }),
      ...(chains.length ? [table('chains', 'Site chains', ['Trail', 'Site', 'Where'], chains.map(chain => [word(chain.name), gauge((chain.step - 1) / chain.steps, HQ_COLOR.exploration, `${chain.step} of ${chain.steps}`), systemCell(env, chain.systemId)]), '')] : []),
      ...(trips.length ? [table('trips', 'Expeditions', ['Fleet', 'Wormhole at', 'Reached', 'Back in'], trips.map(trip => [fleetCell(env, trip.fleetId), systemCell(env, trip.doorId), gauge(trip.reached / Math.max(1, trip.depth), HQ_COLOR.exploration, `${trip.reached} of ${trip.depth}`), time(trip.returnsAt - env.now)]), '')] : []),
      table('scans', 'Latest scans', ['System', 'Found', 'Result', 'Fleet', 'Finished'], (env.state.systems.fleet.surveyReports ?? []).map(report => [
        systemCell(env, report.systemId), word(reportTitle(report).slice(report.systemName.length + 2)), word(findText(env.state, report.loot, report.credits) || '–'), fleetCell(env, report.fleetId, report.fleetName), when(env, report.timestamp),
      ]), 'No system scanned out yet.', { limit: 10 }),
      table('finds', 'Everything found', ['Site', 'Kind', 'Found', 'Where', 'Worked by', 'Marks', 'Goods'], finds.map(entry => [
        word(entry.anomalyName), word(ANOMALY_LABEL[entry.anomalyType]), when(env, entry.timestamp), systemCell(env, entry.systemId), entry.fleetId ? fleetCell(env, entry.fleetId, entry.fleetName) : none('Not worked'), isk(entry.credits ?? 0),
        entry.loot && Object.keys(entry.loot).length ? word(Object.entries(entry.loot).map(([id, units]) => `${full(units)} ${env.good(id)}`).join(', ')) : none(),
      ]), 'Nothing found yet.', { limit: 15 }),
    ],
  };
}

/** <summary>One region.</summary> */
export function regionPage(env: HqEnv, id: string): HqPage | null {
  const region = regionStandings(env).find(entry => String(entry.index) === id);
  if (!region) return null;
  const charter = charterOf(env.state, region.index);
  const cost = pointCost(charter?.points ?? 0);
  const holders = largest([...new Set(region.systems.map(system => holderOf(env.state, system)))].map(holder => ({ holder, held: region.systems.filter(system => holderOf(env.state, system) === holder).length })), entry => entry.held);
  const fleets = env.fleets.filter(fleet => env.system(fleet.currentSystemId)?.regionIndex === region.index);
  return {
    sub: `${count(region.systems.length, 'system')}, mostly held by ${holders[0]?.holder ? FACTION_DEFINITIONS[holders[0].holder].name : 'nobody'}`,
    links: [onMap(region.systems.find(system => env.charted(system.id))?.id ?? region.systems[0].id)],
    tiles: [
      tile('Influence held', full(region.influence), `${signed(region.gained)} ${WEEK}`),
      tile('Next charter point', charter && charter.points >= maxPoints(charter) ? 'Full' : `${cost.influence} influence`, `and ${plain(cost.credits)} mk`, undefined, ['charter']),
      tile('Systems known', `${region.known} of ${region.systems.length}`),
      tile('Net marks', signed(region.income), WEEK),
      tile('Your assets', plain(region.worth)),
      tile('Posts', full(region.posts.length), undefined, undefined, ['posts']),
    ],
    map: regionMapOf(env, region.index),
    tables: [
      ...(fleets.length ? [fleetNowTable(env, fleets, 'Your fleets here')] : []),
      systemTable(env, region.systems.filter(system => env.charted(system.id)), 'Systems you know here', false),
      ...(charter ? charterTables(env, region.index) : []),
    ],
  };
}

/** <summary>One system.</summary> */
export function systemPage(env: HqEnv, id: string): HqPage | null {
  const system = env.system(id);
  if (!system || !env.charted(id)) return null;
  const hops = hopsOf(env).get(id);
  const holder = holderOf(env.state, system);
  const fleets = env.fleets.filter(fleet => fleet.currentSystemId === id);
  const assets = assetsOf(env).filter(asset => asset.place === id);
  const routes = env.routes.filter(route => route.fromSystemId === id || route.toSystemId === id);
  const sites = visibleAnomalies(env.state, id);
  const post = postsOf(env).find(entry => entry.systemId === id);
  const runs = runsIn(env).filter(run => run.fromSystemId === id || run.toSystemId === id);
  const belts = getSystemBeltIds(system);
  return {
    sub: `${SECURITY[system.security]} in ${regionName(env.state.galaxy.seed, system.regionIndex)}, held by ${holder ? FACTION_DEFINITIONS[holder].name : 'nobody'}${id === env.homeId ? '. This is HQ' : ''}`,
    links: [onMap(id)],
    tiles: [
      tile('Jumps from HQ', hops === undefined ? '–' : full(hops)),
      tile('Your fleets here', full(fleets.length), fleets.length === 1 ? fleets[0].name : undefined, undefined, fleets.length === 1 ? GO.fleet(fleets[0].id) : undefined),
      tile('Your assets', plain(sum(assets, asset => asset.worth)), undefined, undefined, assets.length ? GO.place(id) : undefined),
      tile('Net marks', signed(env.byWeek[`y:${id}`] ?? 0), `sales less purchases ${WEEK}`),
      tile('Station', system.stationId ? 'Yes' : 'None', undefined, undefined, system.stationId ? GO.station(id) : undefined),
      ...(post ? [tile('Post', post.name, post.damagedAt ? 'Damaged' : 'Working', post.damagedAt ? HQ_COLOR.warnText : HQ_COLOR.goodText, ['posts'])] : []),
    ],
    tables: [
      ...(fleets.length ? [fleetNowTable(env, fleets, 'Your fleets here')] : []),
      ...(routes.length ? [routeTable(env, routes, 'Your routes through here')] : []),
      table('belts', 'Asteroid belts', ['Belt', 'Ore', 'Left'], belts.map(belt => {
        const definition = ORE_BELTS[belt];
        const back = beltRespawnAtIn(env.state, id, belt);
        return [word(definition?.name ?? belt), word((definition?.outputs ?? []).map(output => env.good(output.resourceId)).join(', ') || '–'), back > env.now ? word(`Back in ${span(back - env.now)}`, HQ_COLOR.warnText) : gauge(definition ? (beltPoolIn(env.state, id, belt) ?? definition.poolSize) / definition.poolSize : null, HQ_COLOR.plain)];
      }), 'No asteroid belts here.'),
      table('signals', 'Signals', ['Signal', 'Kind', 'Scanned'], sites.map(site => [word(site.revealed ? site.name : 'Unknown signal'), site.revealed ? word(ANOMALY_LABEL[site.type]) : none('Not known'), gauge(site.scanProgress / 100)]), 'No signals here now.'),
      ...(assets.length ? [assetTable(env, 'system-assets', 'What you own here', assets, ['Where'], 10)] : []),
      ...(runs.length ? [runsTable(env, runs, 'Trade runs through here', 8)] : []),
    ],
  };
}
