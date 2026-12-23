import { FOCUS_DEFINITIONS, FOCUS_IDS } from '@/game/focus/focus.config';
import { COST_SOURCES, INCOME_SOURCES } from '@/game/history/window';
import { RESOURCE_REGISTRY } from '@/game/resources/resourceRegistry';
import { ASSET_TYPES, assetsOf } from '@/ui/features/hq/model/assets';
import type { HqEnv } from '@/ui/features/hq/model/env';
import { shipName } from '@/ui/features/hq/model/fleets';
import { productionLines } from '@/ui/features/hq/model/industry';
import { sourceLabel } from '@/ui/features/hq/model/money';
import { HQ_SECTIONS } from '@/ui/features/hq/model/nav';
import { GO } from '@/ui/features/hq/model/paths';
import { regionStandings } from '@/ui/features/hq/model/territory';
import type { HqPath } from '@/ui/features/hq/model/types';

/** <summary>One thing the search can open.</summary> */
export interface HqFind {
  label: string;
  kind: string;
  go: HqPath;
}

const SHOWN = 12;

function everything(env: HqEnv): HqFind[] {
  return env.once('finds', () => {
    const owned = new Set(assetsOf(env).map(asset => asset.item));
    const traded = Object.keys(env.state.systems.market.prices);
    const goods = [...new Set([...owned, ...traded])].filter(id => RESOURCE_REGISTRY[id]);
    return [
      ...HQ_SECTIONS.flatMap(section => section.views.map((view, index) => ({ label: index === 0 ? section.label : view.label, kind: index === 0 ? 'Section' : section.label, go: [view.id] }))),
      ...env.fleets.map(fleet => ({ label: fleet.name, kind: 'Fleet', go: GO.fleet(fleet.id) })),
      ...env.fleets.flatMap(fleet => (fleet.wings ?? []).map(wing => ({ label: wing.name, kind: `Wing of ${fleet.name}`, go: GO.wing(fleet.id, wing.id) }))),
      ...env.ships.map(ship => ({ label: shipName(env, ship), kind: 'Ship', go: GO.ship(env, ship) })),
      ...env.pilots.map(pilot => ({ label: pilot.name, kind: 'Pilot', go: GO.pilot(pilot.id) })),
      ...env.routes.map(route => ({ label: route.name, kind: 'Trade route', go: GO.route(route.id) })),
      ...productionLines(env).map(line => ({ label: line.name, kind: 'Production line', go: GO.line(line.id) })),
      ...env.systems.filter(system => env.charted(system.id)).flatMap(system => [
        { label: system.name, kind: 'System', go: GO.system(env, system.id) }, ...(system.stationId ? [{ label: system.name, kind: 'Station', go: GO.station(system.id) }] : []),
      ]),
      ...regionStandings(env).filter(region => region.known > 0).map(region => ({ label: region.name, kind: 'Region', go: GO.region(region.index) })),
      ...goods.map(id => ({ label: env.good(id), kind: owned.has(id) ? 'Item you own' : 'Item', go: GO.item(id) })),
      ...ASSET_TYPES.map(type => ({ label: type.name, kind: 'Assets', go: GO.type(type.name) })),
      ...[...INCOME_SOURCES, ...COST_SOURCES].map(id => ({ label: sourceLabel(id), kind: (INCOME_SOURCES as readonly string[]).includes(id) ? 'Income' : 'Cost', go: GO.source(id) })),
      ...FOCUS_IDS.map(id => ({ label: FOCUS_DEFINITIONS[id].name, kind: 'Path', go: GO.rank(id) })),
    ];
  });
}

/** <summary>What matches the typed words, names that start with them first.</summary> */
export function findInHq(env: HqEnv, query: string): HqFind[] {
  const wanted = query.trim().toLowerCase();
  if (!wanted) return [];
  const score = (label: string): number => {
    const name = label.toLowerCase();
    return name === wanted ? 0 : name.startsWith(wanted) ? 1 : name.includes(` ${wanted}`) ? 2 : name.includes(wanted) ? 3 : 9;
  };
  return everything(env).map((find, index) => ({ find, index, rank: score(find.label) })).filter(entry => entry.rank < 9).sort((a, b) => a.rank - b.rank || a.index - b.index).slice(0, SHOWN).map(entry => entry.find);
}
