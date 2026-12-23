import { HqEnv } from '@/ui/features/hq/model/env';
import { browseOf, crumbsOf, HQ_SECTIONS, pageOf, stripOf, isTimed } from '@/ui/features/hq/model/nav';
import { overviewOf } from '@/ui/features/hq/model/overview';
import { windowOf, type HqRange } from '@/ui/features/hq/model/range';
import type { GameState } from '@/types/game.types';
import type { HqPath } from '@/ui/features/hq/model/types';

const BROKEN = /NaN|undefined|Infinity|\[object|^null$/;

/** <summary>For tests: opens every page that can be reached from HQ and says what is wrong with any of them.</summary>
 * <param name="most">How many pages to open at most.</param> */
export function crawlHq(state: GameState, range: HqRange = '24h', most = 1500): { opened: string[]; problems: string[]; slowest: { path: string; ms: number } } {
  const env = () => new HqEnv(state, windowOf(state, range, null, state.lastUpdatedAt - 9 * 3_600_000));
  const problems: string[] = [];
  const opened: string[] = [];
  const seen = new Set<string>();
  const queue: HqPath[] = HQ_SECTIONS.flatMap(section => section.views.map(view => [view.id]));
  let slowest = { path: '', ms: 0 };
  const check = (where: string, value: unknown, trail: string): void => {
    if (typeof value === 'number' && !Number.isFinite(value)) problems.push(`${where}: ${trail} is ${value}`);
    else if (typeof value === 'string' && BROKEN.test(value)) problems.push(`${where}: ${trail} reads "${value}"`);
    else if (Array.isArray(value)) value.forEach((entry, index) => check(where, entry, `${trail}[${index}]`));
    else if (value && typeof value === 'object') {
      for (const [key, entry] of Object.entries(value)) {
        if (key === 'go' && Array.isArray(entry)) queue.push(entry as HqPath);
        else check(where, entry, `${trail}.${key}`);
      }
    }
  };
  check('overview', overviewOf(env()), 'data');
  while (queue.length > 0 && opened.length < most) {
    const path = queue.shift() as HqPath;
    const id = path.join('/');
    if (seen.has(id)) continue;
    seen.add(id);
    opened.push(id);
    const began = performance.now();
    const at = env();
    const page = pageOf(at, path);
    const parts = [page, browseOf(at, path), crumbsOf(at, path), isTimed(path) ? stripOf(at, path) : null];
    const ms = performance.now() - began;
    if (ms > slowest.ms) slowest = { path: id, ms };
    if (page.sub.startsWith('This is no longer there')) problems.push(`${id}: leads nowhere`);
    parts.forEach((part, index) => check(id, part, ['page', 'browse', 'crumbs', 'strip'][index]));
    for (const table of [...page.first ?? [], ...page.tables ?? []]) {
      if (table.rows.some(row => row.length !== table.columns.length)) problems.push(`${id}: table ${table.id} has rows that do not fit its columns`);
      if (table.rows.length === 0 && !table.empty) problems.push(`${id}: table ${table.id} is empty and says nothing`);
    }
    const ids = [...page.first ?? [], ...page.tables ?? []].map(table => table.id);
    if (new Set(ids).size !== ids.length) problems.push(`${id}: two tables share an id`);
  }
  return { opened, problems, slowest };
}
