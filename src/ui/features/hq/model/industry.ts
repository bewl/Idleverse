import { ORE_YIELD_TABLE } from '@/game/systems/reprocessing/reprocessing.config';
import { MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';
import { getMaxResearchSlots, getResearchSpeedMultiplier, jobSecondsLeft, unitsMade } from '@/game/systems/manufacturing/manufacturing.logic';
import { batchSeconds } from '@/game/tree/industrialistRules';
import { assetsOf, assetTable } from '@/ui/features/hq/model/assets';
import { materialTable } from '@/ui/features/hq/model/assetPages';
import type { HqEnv } from '@/ui/features/hq/model/env';
import { capital, clock, count, full, percent, plain, signed, span } from '@/ui/features/hq/model/format';
import { GO } from '@/ui/features/hq/model/paths';
import { changeTile, columnChart, gauge, isk, largest, link, none, num, overTime, sideBySide, sum, systemCell, table, tile, time, word } from '@/ui/features/hq/model/parts';
import { HQ_COLOR, type HqCell, type HqLegendItem, type HqPage } from '@/ui/features/hq/model/types';

/** <summary>The id of the refinery among the production lines.</summary> */
export const REFINERY = 'refinery';
const BUSY: readonly HqLegendItem[] = [{ label: 'Running', color: HQ_COLOR.industry }, { label: 'Nothing to do', color: '#475569' }];
const NOTHING_MADE = 'Nothing was made in this period. Goods from the refinery and the factory are counted here.';

/** <summary>A place that makes things: a factory line or the refinery, what it works on and how busy it was.</summary> */
export interface ProductionLine {
  id: string;
  name: string;
  systemId: string | null;
  job: string | null;
  item: string | null;
  fraction: number | null;
  leftMs: number | null;
  /** <summary>Share of the period it had something to do, or null when that is not on record.</summary> */
  busy: number | null;
}

const outputOf = (recipeId: string): string | null => Object.keys(MANUFACTURING_RECIPES[recipeId]?.outputs ?? {})[0] ?? null;

/** <summary>Every factory line and the refinery.</summary> */
export function productionLines(env: HqEnv): ProductionLine[] {
  return env.once('production', () => {
    const { manufacturing, reprocessing } = env.state.systems;
    const measured = env.timedMs(env.window) / 1000;
    const busy = (id: string) => (measured > 0 ? Math.min(1, (env.by[`l:${id}`] ?? 0) / measured) : null);
    const lines = env.lines.map((line, index): ProductionLine => {
      const job = manufacturing.queue[index];
      const recipe = job && MANUFACTURING_RECIPES[job.recipeId];
      const total = recipe ? recipe.timeCost * job.quantity : 0;
      return {
        id: String(index), name: line.systemId === env.homeId ? index === 0 ? 'Factory at HQ' : `Factory line ${index + 1} at HQ` : `Factory at ${line.systemId ? env.place(line.systemId) : 'an Outpost'}`, systemId: index === 0 ? env.homeId : line.systemId,
        job: recipe ? `${full(unitsMade(job.recipeId, job.quantity))} × ${recipe.name}` : null, item: job ? outputOf(job.recipeId) : null,
        fraction: total > 0 ? job.progress / total : null, leftMs: total > 0 ? jobSecondsLeft(env.state, job, line.speed) * 1000 : null, busy: busy(String(index)),
      };
    });
    const batch = reprocessing.queue[0];
    const batchTime = batchSeconds(env.state);
    return [...lines, {
      id: REFINERY, name: 'Refinery at HQ', systemId: env.homeId, job: batch ? `${full(batch.amount)} ${env.good(batch.oreId)}` : null, item: batch?.oreId ?? null,
      fraction: batch ? batch.progress / batchTime : null, leftMs: batch ? (reprocessing.queue.length * batchTime - batch.progress) * 1000 : null, busy: busy(REFINERY),
    }];
  });
}

/** <summary>What was made in the period, the most valuable first.</summary>
 * <param name="kind">Only what the factory made, or only what the refinery made.</param> */
export function madeIn(env: HqEnv, by: Record<string, number> = env.by, kind?: 'factory' | 'refinery'): Array<{ id: string; units: number; worth: number }> {
  const minerals = new Set(Object.values(ORE_YIELD_TABLE).flatMap(yields => Object.keys(yields)));
  return largest(Object.entries(by).filter(([key]) => key.startsWith('m:')).map(([key, units]) => ({ id: key.slice(2), units, worth: units * env.priceAtHq(key.slice(2)) }))
    .filter(entry => !kind || minerals.has(entry.id) === (kind === 'refinery')), entry => entry.worth);
}

/** <summary>What production made and how busy it was.</summary> */
export function industryPage(env: HqEnv): HqPage {
  const lines = productionLines(env);
  const made = madeIn(env);
  const worth = sum(made, entry => entry.worth);
  const factory = sum(madeIn(env, env.by, 'factory'), entry => entry.worth);
  const before = env.byBefore && sum(madeIn(env, env.byBefore), entry => entry.worth);
  const income = env.io.industry ?? 0;
  const running = lines.filter(line => line.job);
  const measured = lines.filter(line => line.busy !== null);
  const known = new Set(madeIn(env, env.by, 'refinery').map(entry => entry.id));
  const worthOf = (by: Record<string, number> | undefined, minerals: boolean) => sum(Object.entries(by ?? {}).filter(([key]) => key.startsWith('m:') && known.has(key.slice(2)) === minerals), ([key, units]) => units * env.priceAtHq(key.slice(2)));
  const legend = [{ label: 'Factory', color: HQ_COLOR.industry }, { label: 'Refinery', color: HQ_COLOR.mining }];
  return {
    sub: 'What your factory and refinery make',
    links: [{ label: 'Open Industry', to: { panel: 'manufacturing' } }],
    tiles: [
      changeTile('Worth of goods made', plain(worth), worth, before),
      changeTile('Goods sold', signed(income), income, env.ioBefore && (env.ioBefore.industry ?? 0), 'more', GO.source('industry')),
      tile('Running now', `${running.length} of ${lines.length}`, running.length < lines.length ? `idle: ${lines.filter(line => !line.job).map(line => line.name).join(', ')}` : undefined, HQ_COLOR.warnText, ['jobs']),
      tile('Factory share', worth > 0 ? percent(factory / worth) : '–', 'of what was made'),
    ],
    charts: [
      columnChart('made-time', 'Goods made over time', overTime(env, [{ ...legend[0], of: bucket => worthOf(bucket.by, false) }, { ...legend[1], of: bucket => worthOf(bucket.by, true) }], true), NOTHING_MADE, { legend }),
      columnChart('lines-busy', 'How busy each line was', measured.map(line => ({ label: line.name, go: GO.line(line.id), segments: [{ value: (line.busy ?? 0) * 100, color: BUSY[0].color, label: BUSY[0].label }, { value: (1 - (line.busy ?? 0)) * 100, color: BUSY[1].color, label: BUSY[1].label }] })), 'Nothing recorded in this period yet. Time is counted from now on.', { legend: BUSY, everyLabel: true, format: value => `${Math.round(value)}%` }),
    ],
    tables: [
      table('lines', 'Production lines', ['Line', 'Where', 'Working on', 'Progress', 'Time left', 'Busy'], lines.map(line => [link(line.name, GO.line(line.id)), systemCell(env, line.systemId), line.job && line.item ? link(line.job, GO.item(line.item)) : word('Nothing', HQ_COLOR.warnText), gauge(line.fraction), time(line.leftMs), gauge(line.busy, HQ_COLOR.industry)]), ''),
      table('made', 'What was made', ['Good', 'Made', 'Per hour', 'Worth', 'Share'], made.map(entry => [link(env.good(entry.id), GO.item(entry.id)), num(entry.units), num(entry.units / env.hours, plain(entry.units / env.hours)), isk(entry.worth), gauge(worth > 0 ? entry.worth / worth : null, HQ_COLOR.plain)]), NOTHING_MADE, { limit: 12 }),
      materialTable(env),
    ],
  };
}

interface Job { name: HqCell; kind: string; amount: string; fraction: number; leftMs: number | null; worth: number }

function jobsOf(env: HqEnv): Job[] {
  const { manufacturing, reprocessing } = env.state.systems;
  const speed = getResearchSpeedMultiplier(env.state);
  const batchTime = batchSeconds(env.state);
  const blueprintName = (id: string) => MANUFACTURING_RECIPES[manufacturing.blueprints.find(entry => entry.id === id)?.itemId ?? '']?.name ?? 'Blueprint';
  return [
    ...manufacturing.queue.flatMap((job, index): Job[] => {
      const recipe = MANUFACTURING_RECIPES[job.recipeId];
      if (!recipe) return [];
      const total = recipe.timeCost * job.quantity;
      const line = env.lines[index];
      const output = outputOf(job.recipeId);
      return [{ name: output ? link(recipe.name, GO.item(output)) : word(recipe.name), kind: line ? 'Factory' : 'Factory, waiting', amount: full(unitsMade(job.recipeId, job.quantity)), fraction: job.progress / total, leftMs: line ? jobSecondsLeft(env.state, job, line.speed) * 1000 : null, worth: sum(Object.entries(recipe.outputs), ([id, amount]) => amount * job.quantity * env.priceAtHq(id)) }];
    }),
    ...reprocessing.queue.map((batch, index): Job => ({ name: link(env.good(batch.oreId), GO.item(batch.oreId)), kind: index === 0 ? 'Refinery' : 'Refinery, waiting', amount: full(batch.amount), fraction: batch.progress / batchTime, leftMs: ((index + 1) * batchTime - (reprocessing.queue[0]?.progress ?? 0)) * 1000, worth: batch.amount * env.priceAtHq(batch.oreId) })),
    ...manufacturing.researchJobs.map((job): Job => ({ name: word(blueprintName(job.blueprintId)), kind: 'Research', amount: `to level ${job.targetLevel}`, fraction: job.progress / job.totalTime, leftMs: ((job.totalTime - job.progress) / speed) * 1000, worth: 0 })),
    ...manufacturing.copyJobs.map((job): Job => ({ name: word(blueprintName(job.blueprintId)), kind: 'Copying', amount: count(job.runs, 'run'), fraction: job.progress / job.totalTime, leftMs: ((job.totalTime - job.progress) / speed) * 1000, worth: 0 })),
  ];
}

/** <summary>Every job running or waiting.</summary> */
export function jobsPage(env: HqEnv): HqPage {
  const jobs = jobsOf(env);
  const { manufacturing, reprocessing } = env.state.systems;
  const next = jobs.filter(job => job.leftMs !== null).sort((a, b) => (a.leftMs ?? 0) - (b.leftMs ?? 0))[0];
  const research = manufacturing.researchJobs.length + manufacturing.copyJobs.length;
  return {
    sub: 'Everything being made, refined, researched or copied',
    tiles: [
      tile('Factory jobs', full(manufacturing.queue.length), `${count(env.lines.length, 'line')} working on them`),
      tile('Refinery batches', full(reprocessing.queue.length)),
      tile('Research and copying', `${research} of ${getMaxResearchSlots(env.state)}`, 'slots in use', undefined, ['blueprints']),
      tile('Next to finish', next?.leftMs ? span(next.leftMs) : '–', next?.name.text),
      tile('Worth when done', plain(sum(jobs.filter(job => job.kind.startsWith('Factory')), job => job.worth)), 'from the factory'),
    ],
    tables: [table('jobs', 'Every job', ['Job', 'Kind', 'Amount', 'Progress', 'Time left', 'Done', 'Worth'], jobs.map(job => [job.name, word(job.kind), { ...num(0, job.amount), words: true, sort: job.amount }, gauge(job.fraction), time(job.leftMs), job.leftMs === null ? none('Waiting') : num(job.leftMs, clock(env.now + job.leftMs, env.now)), job.worth > 0 ? isk(job.worth) : num(0, '–', HQ_COLOR.soft)]), 'Nothing is being made, refined or researched.', { limit: 20 })],
  };
}

/** <summary>Every blueprint.</summary> */
export function blueprintsPage(env: HqEnv): HqPage {
  const { blueprints, researchJobs, copyJobs } = env.state.systems.manufacturing;
  const originals = blueprints.filter(entry => entry.type === 'original');
  const name = (itemId: string) => MANUFACTURING_RECIPES[itemId]?.name ?? itemId;
  return {
    sub: 'What you can build and how far each design is researched',
    tiles: [
      tile('Blueprints', full(blueprints.length), `${originals.length} original, ${count(blueprints.length - originals.length, 'copy', 'copies')}`),
      tile('Advanced', full(blueprints.filter(entry => entry.tier === 2).length)),
      tile('Average research', originals.length ? `Level ${(sum(originals, entry => entry.researchLevel) / originals.length).toFixed(1)}` : '–', 'of 10, originals only'),
      tile('Being worked on', full(researchJobs.length + copyJobs.length), undefined, undefined, ['jobs']),
    ],
    charts: [sideBySide('research-levels', 'Research level of the best originals', largest(originals, entry => entry.researchLevel).filter(entry => entry.researchLevel > 0).slice(0, 14).map(entry => ({ label: name(entry.itemId), value: entry.researchLevel, color: HQ_COLOR.plain, note: 'of 10' })), 'No blueprint has been researched yet.', full)],
    tables: [table('blueprints', 'Every blueprint', ['Blueprint', 'Tech', 'Kind', 'Research level', 'Runs left', 'State', 'Progress'], largest(blueprints, entry => entry.researchLevel).map(entry => {
      const research = researchJobs.find(job => job.blueprintId === entry.id);
      const copy = copyJobs.find(job => job.blueprintId === entry.id);
      const job = research ?? copy;
      const output = outputOf(entry.itemId);
      return [output ? link(name(entry.itemId), GO.item(output)) : word(name(entry.itemId)), word(entry.tier === 2 ? 'Advanced' : 'Standard'), word(capital(entry.type)), gauge(entry.researchLevel / 10, HQ_COLOR.plain, `${entry.researchLevel} of 10`), entry.copiesRemaining === null ? none('No limit') : num(entry.copiesRemaining), word(research ? 'Being researched' : copy ? 'Being copied' : 'Free', job ? HQ_COLOR.activeText : undefined), gauge(job ? job.progress / job.totalTime : null)];
    }), 'No blueprints yet.', { limit: 20 })],
  };
}

/** <summary>One production line.</summary> */
export function linePage(env: HqEnv, id: string): HqPage | null {
  const line = productionLines(env).find(entry => entry.id === id);
  if (!line) return null;
  const refinery = id === REFINERY;
  const measured = env.timedMs(env.window);
  const queue = jobsOf(env).filter(job => job.kind.startsWith(refinery ? 'Refinery' : 'Factory'));
  const made = madeIn(env, env.by, refinery ? 'refinery' : 'factory');
  const items = new Set(made.map(entry => entry.id));
  return {
    sub: refinery ? 'Turns ore into minerals' : 'Builds parts, modules and ships',
    links: [{ label: 'Open Industry', to: { panel: 'manufacturing' } }],
    tiles: [
      tile('Working on', line.job ?? 'Nothing', line.fraction === null ? undefined : `${percent(line.fraction)} done`, undefined, line.item ? GO.item(line.item) : undefined),
      tile('Time left', line.leftMs === null ? '–' : span(line.leftMs), line.leftMs === null ? undefined : `done ${clock(env.now + line.leftMs, env.now)}`),
      tile('Busy', line.busy === null ? '–' : percent(line.busy), line.busy === null ? 'nothing recorded yet' : `${span(line.busy * measured)} of ${span(measured)}`),
      tile(refinery ? 'Minerals made' : env.lines.length > 1 ? 'Made on all lines' : 'Goods made', plain(sum(made, entry => entry.worth)), 'worth, in this period'),
    ],
    charts: [columnChart('line-time', 'Time running', overTime(env, [{ label: 'running', color: HQ_COLOR.industry, of: bucket => (bucket.by?.[`l:${id}`] ?? 0) * 1000 }], true), 'Nothing recorded in this period yet.', { format: span })],
    tables: [
      table('line-queue', 'In the queue', ['Job', 'Kind', 'Amount', 'Progress', 'Time left'], queue.map(job => [job.name, word(job.kind), word(job.amount), gauge(job.fraction), time(job.leftMs)]), 'The queue is empty.', { limit: 10 }),
      table('line-made', refinery ? 'Minerals made' : 'Goods made', ['Good', 'Made', 'Worth'], made.map(entry => [link(env.good(entry.id), GO.item(entry.id)), num(entry.units), isk(entry.worth)]), NOTHING_MADE, { limit: 10 }),
      assetTable(env, 'line-output', 'Where its output is now', assetsOf(env).filter(asset => items.has(asset.item)), ['Type'], 10, 'None of its output is left.'),
    ],
  };
}
