import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { cpus } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { build } from 'vite';

const FOCUSES = ['mercenary', 'explorer', 'trader', 'industrialist'];
const MARKS = [1, 3, 8, 24, 48, 72, 168, 336];
const HELP = `npm run sim -- [options]

  --hours <n>      Hours to play. Default 72.
  --focus <list>   ${FOCUSES.join(', ')} or all, comma separated. Default: the first four.
  --luck <list>    Numbers that decide random events, comma separated. Default 1.
  --day <list>     Days after the usual start to found on, comma separated. Another day has other contracts and market events. Default 0.
  --tree <n>       Spend skill points in this region of the focus's skill tree, 1 to 6. Default: no skills are taken.
  --step <n>       Game seconds per tick. Default 10, the same as earlier runs.
  --name <name>    Where to keep the results, under .sim. Default last.
  --from <n>       Carry on from this hour of an earlier run instead of founding.
  --of <name>      The run --from reads. Default: the same as --name.
  --compare <name> Compare the results with an earlier run.
  --profile        Also write CPU profiles next to the results.
  --jobs <n>       Playthroughs at once. Default: half the processor threads, at most 4.`;

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { values: options } = parseArgs({
  options: {
    hours: { type: 'string', default: '72' },
    focus: { type: 'string', default: FOCUSES.join(',') },
    luck: { type: 'string', default: '1' },
    day: { type: 'string', default: '0' },
    tree: { type: 'string' },
    step: { type: 'string', default: '10' },
    name: { type: 'string', default: 'last' },
    from: { type: 'string' },
    of: { type: 'string' },
    compare: { type: 'string' },
    profile: { type: 'boolean', default: false },
    jobs: { type: 'string', default: String(Math.max(1, Math.min(4, Math.floor(cpus().length / 2)))) },
    help: { type: 'boolean', default: false },
  },
});

const store = name => join(root, '.sim', name);
const runName = ({ focus, luck, day }) => `${focus}-${luck}${day ? `-day${day}` : ''}`;
const fileOf = (name, job, hour) => join(store(name), `${runName(job)}-${hour}.json`);
const read = file => existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
const millions = isk => `${(isk / 1e6).toFixed(2)}M`;

async function bundle() {
  const outDir = join(root, '.sim', `bundle-${process.pid}`);
  await build({
    root,
    logLevel: 'error',
    build: { ssr: 'src/sim/main.ts', outDir, emptyOutDir: true, minify: false, copyPublicDir: false, rollupOptions: { output: { entryFileNames: 'main.mjs' } } },
  });
  return outDir;
}

function play(bundleDir, job) {
  return new Promise(resolve => {
    const started = performance.now();
    const profile = options.profile ? ['--cpu-prof', `--cpu-prof-dir=${job.outDir}`, `--cpu-prof-name=${runName(job)}.cpuprofile`] : [];
    const child = spawn(process.execPath, [...profile, join(bundleDir, 'main.mjs'), JSON.stringify(job)], { stdio: ['ignore', 'inherit', 'inherit'] });
    child.on('close', code => resolve({ ...job, code, seconds: (performance.now() - started) / 1000 }));
  });
}

function report(result, marks) {
  const last = read(fileOf(options.name, result, marks.at(-1)));
  const cells = marks.map(hour => {
    const now = read(fileOf(options.name, result, hour));
    if (!now) return `${hour}h -`;
    const before = options.compare ? read(fileOf(options.compare, result, hour)) : null;
    const against = !options.compare ? '' : !before ? ' (nothing to compare)' : JSON.stringify(before.state) === JSON.stringify(now.state) ? ' (identical)' : ` (was ${millions(before.worth)})`;
    return `${hour}h ${millions(now.worth)}${against}`;
  });
  console.log(`${result.focus} luck ${result.luck}${result.day ? ` day ${result.day}` : ''}  ${result.seconds.toFixed(0)}s${result.code === 0 ? '' : '  FAILED'}  ranks ${last?.ranks ?? '-'}\n  ${cells.join('  ')}\n  ${JSON.stringify(last?.orders ?? {})}`);
}

async function main() {
  if (options.help) return console.log(HELP);
  const hours = Number(options.hours);
  const from = Number(options.from ?? 0);
  const marks = [...new Set([...MARKS.filter(hour => hour > from && hour < hours), hours])];
  const starts = options.luck.split(',').flatMap(luck => options.day.split(',').map(day => ({ luck: Number(luck), day: Number(day) })));
  const jobs = options.focus.split(',').flatMap(focus => starts.map(start => ({
    focus, ...start, marks, stepSeconds: Number(options.step), outDir: store(options.name),
    ...(options.tree ? { tree: Number(options.tree) - 1 } : {}),
    ...(from > 0 ? { fromFile: fileOf(options.of ?? options.name, { focus, ...start }, from) } : {}),
  })));
  const missing = jobs.find(job => job.fromFile && !existsSync(job.fromFile));
  if (missing) throw new Error(`No checkpoint at ${missing.fromFile}`);
  mkdirSync(store(options.name), { recursive: true });
  const bundleDir = await bundle();
  try {
    const waiting = [...jobs];
    await Promise.all(Array.from({ length: Number(options.jobs) }, async () => {
      for (let job = waiting.shift(); job; job = waiting.shift()) {
        const result = await play(bundleDir, job);
        report(result, marks);
        if (result.code !== 0) process.exitCode = 1;
      }
    }));
  } finally {
    rmSync(bundleDir, { recursive: true, force: true });
  }
}

await main();
