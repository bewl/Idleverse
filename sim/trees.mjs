import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, workerData } from 'node:worker_threads';
import { build } from 'vite';

const PATHS = ['mercenary', 'explorer', 'trader', 'industrialist'];
const TRIES = Number(process.argv[2] ?? 12);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');

if (isMainThread) {
  const outDir = join(root, '.sim', `trees-${process.pid}`);
  await build({ root, logLevel: 'error', build: { ssr: 'src/game/tree/layout/bake.ts', outDir, emptyOutDir: true, minify: false, copyPublicDir: false, rollupOptions: { output: { entryFileNames: 'bake.mjs' } } } });
  try {
    await Promise.all(PATHS.map(path => new Promise((done, fail) => {
      new Worker(fileURLToPath(import.meta.url), { workerData: { path, file: join(outDir, 'bake.mjs'), tries: TRIES } }).on('error', fail).on('exit', done);
    })));
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
} else {
  const { path, file, tries } = workerData;
  const { bakeBest } = await import(pathToFileURL(file).href);
  const { tree, findings, cost, misses } = bakeBest(path, tries);
  const problems = [...findings.faults.map(({ text, at }) => `${text} at ${at.map(Math.round).join(', ')}`), ...misses];
  console.log(`${path}: ${findings.nodes} nodes, ${findings.loops} loops, way ${tree.seed}, ${cost.toFixed(1)} from ideal${problems.length > 0 ? `\n  ${problems.join('\n  ')}` : ''}`);
  if (problems.length > 0) process.exitCode = 1;
  else {
    mkdirSync(join(root, 'src/game/tree/shapes'), { recursive: true });
    const { nodes, links, ...rest } = tree;
    const rows = list => `[\n${list.map(entry => `    ${JSON.stringify(entry)}`).join(',\n')}\n  ]`;
    writeFileSync(join(root, `src/game/tree/shapes/${path}.json`), `{\n  "seed": ${rest.seed},\n  "starts": ${JSON.stringify(rest.starts)},\n  "nodes": ${rows(nodes)},\n  "links": ${rows(links)},\n  "ornaments": ${rows(rest.ornaments)}\n}\n`);
  }
}
