import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { playthrough, simStart, type SimCheckpoint, type SimFocus } from '@/sim/playthrough';
import { takeOverWorld } from '@/sim/world';

/** <summary>One playthrough as the runner asks for it.</summary> */
interface SimJob {
  focus: SimFocus;
  luck: number;
  day: number;
  marks: number[];
  stepSeconds: number;
  outDir: string;
  tree?: number;
  fromFile?: string;
}

const job = JSON.parse(process.argv[2]) as SimJob;
const from = job.fromFile ? JSON.parse(readFileSync(job.fromFile, 'utf8')) as SimCheckpoint : undefined;
const world = takeOverWorld(simStart(from ? from.day : job.day) + (from?.hour ?? 0) * 3_600_000, from?.randomState ?? job.luck);

mkdirSync(job.outDir, { recursive: true });
playthrough(world, { focus: job.focus, marks: job.marks, stepSeconds: job.stepSeconds, day: job.day, tree: job.tree, from }, checkpoint => {
  writeFileSync(`${job.outDir}/${job.focus}-${job.luck}${job.day ? `-day${job.day}` : ''}-${checkpoint.hour}.json`, JSON.stringify(checkpoint));
});
