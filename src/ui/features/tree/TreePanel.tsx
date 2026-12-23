import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { FOCUS_DEFINITIONS, type FocusId } from '@/game/focus/focus.config';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { lostWith, skillBlocker, takenNodes, treeBuild, treePoints, waitingFor } from '@/game/tree/build';
import { buildEffects, sumEffects } from '@/game/tree/effects';
import { TREE_TOPICS } from '@/game/tree/keyText';
import { treeKeyDef, type TreeEffects, type TreeKey } from '@/game/tree/keys';
import { TREE_CONTENT, TREE_PATHS, amountText, effectLines, treeNodes, type TreeNode } from '@/game/tree/nodes';
import { MAX_CORNERSTONES, TREE_CAP, routeTo } from '@/game/tree/route';
import { treeShape, type TreeShape } from '@/game/tree/shape';
import { TreeCanvas, type TreeCanvasHandle } from '@/ui/features/tree/TreeCanvas';
import { KIND_NAME, clusterName, findSkills, isStart } from '@/ui/features/tree/treeModel';
import { ActionButton, Meter, SectionLabel, cx } from '@/ui/primitives';

const NO_IDS: readonly number[] = [];
const MOST_FOUND = 40;

const points = (count: number) => `${count} ${count === 1 ? 'point' : 'points'}`;
const wordsOf = (node: TreeNode) => effectLines(node.effects).map(line => line.text).join('. ');

function EffectList({ effects, now, next }: { effects: TreeEffects; now?: TreeEffects; next?: TreeEffects }) {
  return (
    <ul className="flex flex-col gap-1.5">
      {effectLines(effects).map(line => {
        const before = now && amountText(line.key, now[line.key] ?? 0);
        const after = next && amountText(line.key, next[line.key] ?? 0);
        const { limit } = treeKeyDef(line.key);
        const most = line.price || limit === undefined ? null : amountText(line.key, limit);
        const full = most !== null && (now && next ? before === after : !now && effects[line.key] === limit);
        return (
          <li key={line.key} className="font-ui text-ui-sm leading-snug">
            <span className={line.price ? 'text-amber-200' : 'text-ink'}>{line.text}</span>
            {before && after && before !== after && <span className="block text-ui-xs text-ink-muted">In your build: <span className="text-ink">{before}</span> → <span className="font-semibold text-emerald-300">{after}</span>{most && `, ${most} at most`}</span>}
            {full && <span className="block text-ui-xs text-amber-200">{next ? `Adds nothing: ${most} is the most, and your build has it` : 'The most it can be'}</span>}
          </li>
        );
      })}
      {[...new Set(Object.keys(effects).flatMap(key => treeKeyDef(key as TreeKey).note ?? []))].map(note => <li key={note} className="font-ui text-ui-xs leading-snug text-ink-muted">{note}</li>)}
    </ul>
  );
}

function Fact({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return <div className="flex justify-between gap-3 font-ui text-ui-xs"><dt className="shrink-0 text-ink-muted">{label}</dt><dd className={cx('text-right', tone ?? 'text-ink')}>{value}</dd></div>;
}

function startsAsDrawn({ starts, spots }: TreeShape): Array<{ id: number; region: number }> {
  return starts.map((id, region) => ({ id, region })).sort((a, b) => Math.round((spots[a.id].y - spots[b.id].y) / 20) || spots[a.id].x - spots[b.id].x);
}

function StartIcon({ shape, region, color }: { shape: TreeShape; region: number; color: string }) {
  const places = shape.starts.map(id => shape.spots[id]);
  const furthest = Math.max(...places.map(({ x, y }) => Math.hypot(x, y)));
  const at = ({ x, y }: { x: number; y: number }) => ({ x: 11 + x / furthest * 8, y: 11 + y / furthest * 8 });
  return (
    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 22 22" className="shrink-0">
      {places.map((spot, i) => <circle key={i} cx={at(spot).x} cy={at(spot).y} r={i === region ? 3 : 1.5} fill={i === region ? color : '#64748b'} />)}
    </svg>
  );
}

function PathTabs({ path, onPick }: { path: FocusId; onPick: (path: FocusId) => void }) {
  const left = useGameStore(s => TREE_PATHS.map(id => treePoints(treeBuild(s.state, id)).left).join(' ')).split(' ').map(Number);
  return (
    <div role="tablist" aria-label="Skill trees" className="pointer-events-auto flex gap-1 rounded-xl border border-surface-600/60 bg-[#080d19]/90 p-1">
      {TREE_PATHS.map((id, at) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={id === path}
          aria-label={`${FOCUS_DEFINITIONS[id].name}, ${left[at]} to spend`}
          onClick={() => onPick(id)}
          className={cx('flex min-h-[34px] items-center gap-2 rounded-lg px-3 font-ui text-ui-sm font-semibold', id === path ? 'bg-cyan-500/15 text-ink-strong' : 'text-ink-muted hover:bg-surface-800 hover:text-ink')}
        >
          {FOCUS_DEFINITIONS[id].name}
          {left[at] > 0 && <span className="rounded-full bg-cyan-400 px-1.5 text-ui-xs font-bold tabular-nums text-[#04121c]">{left[at]}</span>}
        </button>
      ))}
    </div>
  );
}

/** <summary>The skill trees, one at a time: the one of the main focus first, unless another was open or is asked for.</summary> */
export function TreePanel() {
  const focus = useGameStore(s => s.state.corp.focus);
  const { path: open = focus ?? 'explorer', picked } = useUiStore(s => s.panelStates.tree);
  const setPanelState = useUiStore(s => s.setPanelState);
  const focusTarget = useUiStore(s => s.focusTarget);
  const clearFocus = useUiStore(s => s.clearFocus);
  const asked = TREE_PATHS.find(id => id === focusTarget?.entityId);

  useEffect(() => {
    if (!asked) return;
    setPanelState('tree', { path: asked });
    clearFocus();
  }, [asked, setPanelState, clearFocus]);

  return <PathTree key={open} path={open} picked={picked?.[open]} onPath={path => setPanelState('tree', { path })} onPick={id => setPanelState('tree', { picked: { ...picked, [open]: id } })} />;
}

function PathTree({ path, picked: saved, onPath, onPick }: { path: FocusId; picked: number | undefined; onPath: (path: FocusId) => void; onPick: (id: number) => void }) {
  const content = TREE_CONTENT[path]!;
  const nodes = treeNodes(path);
  const shape = treeShape(path);
  const canvas = useRef<TreeCanvasHandle>(null);
  const build = useGameStore(s => treeBuild(s.state, path));
  const startTree = useGameStore(s => s.startSkillTree);
  const take = useGameStore(s => s.takeSkill);
  const takeBack = useGameStore(s => s.takeBackSkill);
  const clear = useGameStore(s => s.clearSkillTree);
  const picked = saved ?? build.start ?? shape.starts[0];
  const [clearing, setClearing] = useState(false);
  const [words, setWords] = useState('');
  const sought = useDeferredValue(words);

  const { start } = build;
  const spentIds = build.nodes;
  const taken = useMemo(() => takenNodes({ start, nodes: spentIds, xp: 0 }), [start, spentIds]);
  const route = useMemo(() => start === null || taken.has(picked) ? NO_IDS : routeTo(shape, taken, picked), [shape, start, taken, picked]);
  const plan = useMemo(() => new Set(route), [route]);
  const now = buildEffects(path, build);
  const nextEffects = useMemo(() => route.length > 0 ? sumEffects(path, [...spentIds, ...route]) : undefined, [path, spentIds, route]);
  const onTheWay = useMemo(() => route.length > 1 ? sumEffects(path, route.slice(0, -1)) : null, [path, route]);
  const found = useMemo(() => findSkills(content, nodes, wordsOf, sought), [content, nodes, sought]);
  const score = treePoints(build);
  const waiting = useGameStore(s => waitingFor(s.state, nodes[picked].effects).join('. '));

  const node = nodes[picked];
  const held = spentIds.filter(id => nodes[id].kind === 'cornerstone');
  const lost = lostWith(path, build, picked);
  const beginning = isStart(shape, picked) && (start === null || (spentIds.length === 0 && picked !== start));
  const blocker = beginning ? null : skillBlocker(path, build, route);
  const travel = route.filter(id => nodes[id].kind === 'travel').length;

  const pick = (id: number) => {
    setClearing(false);
    onPick(id);
  };
  const show = (id: number) => {
    pick(id);
    canvas.current?.lookAt(id);
  };
  const costText = (id: number) => {
    if (id === start) return 'Your start';
    if (taken.has(id)) return 'Taken';
    if (start === null) return isStart(shape, id) ? 'You can start here' : 'Pick a start first';
    const cost = routeTo(shape, taken, id).length;
    return cost > score.left ? `${points(cost)}, you have ${score.left}` : points(cost);
  };

  return (
    <div className="flex min-h-0 flex-1">
      <div className="relative min-w-0 flex-1 bg-[#04060c]">
        <TreeCanvas ref={canvas} shape={shape} content={content} nodes={nodes} start={start} taken={taken} plan={plan} picked={picked} onPick={pick} costText={costText} />
        <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-start justify-between gap-2">
          <PathTabs path={path} onPick={onPath} />
          <div className="pointer-events-auto ml-auto flex gap-2">
            <ActionButton aria-label="Zoom out" onClick={() => canvas.current?.zoomBy(1 / 1.5)}>−</ActionButton>
            <ActionButton aria-label="Zoom in" onClick={() => canvas.current?.zoomBy(1.5)}>+</ActionButton>
            <ActionButton onClick={() => canvas.current?.showAll()}>Whole tree</ActionButton>
          </div>
        </div>
      </div>

      <aside aria-label="Your build" className="flex w-[340px] shrink-0 flex-col border-l border-surface-600/60 bg-[#080d19]">
        <div className="flex shrink-0 flex-col gap-2 border-b border-surface-600/60 px-4 py-3">
          <div className="flex items-baseline justify-between gap-3 font-ui">
            <p className="text-ui-sm text-ink-muted"><span className={cx('text-ui-2xl font-semibold tabular-nums', score.left > 0 ? 'text-cyan-200' : 'text-ink-strong')}>{score.left}</span> to spend</p>
            <p className="text-ui-sm tabular-nums text-ink-muted">{score.spent} spent, {score.earned} of {TREE_CAP} earned</p>
          </div>
          {score.needed > 0 && <Meter value={score.into / score.needed} label="Next point" showValue valueText={`${Math.floor(score.into)} of ${score.needed} experience`} />}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">
          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5 font-ui text-ui-xs font-semibold text-ink-muted">
              Find a skill
              <input
                type="search"
                value={words}
                onChange={event => setWords(event.target.value)}
                placeholder="Name, cluster or effect"
                className="min-h-[36px] rounded-lg border border-surface-600 bg-surface-900 px-3 text-ui-sm font-normal text-ink-strong placeholder:text-ink-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400"
              />
            </label>
            {sought.trim() ? (
              <ul className="flex flex-col gap-1" aria-label="Skills found">
                {found.slice(0, MOST_FOUND).map(entry => (
                  <li key={entry.id}>
                    <button type="button" onClick={() => show(entry.id)} className="w-full rounded-lg border border-transparent px-2.5 py-2 text-left font-ui hover:border-surface-600 hover:bg-surface-800">
                      <span className="flex items-baseline justify-between gap-2 text-ui-sm font-semibold text-ink-strong"><span>{entry.name}</span><span className="shrink-0 text-ui-xs font-normal text-ink-muted">{costText(entry.id)}</span></span>
                      <span className="block text-ui-xs leading-snug text-ink-muted">{wordsOf(entry)}</span>
                    </button>
                  </li>
                ))}
                <li className="px-2.5 font-ui text-ui-xs text-ink-muted">{found.length === 0 ? 'No skill matches.' : found.length > MOST_FOUND ? `${MOST_FOUND} of ${found.length} shown` : `${found.length} found`}</li>
              </ul>
            ) : (
              <>
                <section className="flex flex-col gap-2">
                  <SectionLabel className="!px-0">{start === null ? 'Pick a start' : `Started in ${content.regions[nodes[start].region].name}`}</SectionLabel>
                  <div className="grid grid-cols-2 gap-1.5">
                    {startsAsDrawn(shape).map(({ id, region }) => (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={id === picked}
                        onClick={() => pick(id)}
                        className={cx('flex min-h-[34px] items-center gap-2 rounded-lg border px-2.5 text-left font-ui text-ui-xs', id === picked ? 'border-cyan-300/70 bg-cyan-500/10 text-ink-strong' : 'border-surface-600 bg-surface-900 text-ink hover:border-slate-500')}
                      >
                        <StartIcon shape={shape} region={region} color={content.color} />
                        {content.regions[region].name}
                      </button>
                    ))}
                  </div>
                </section>
                <section className="flex flex-col gap-1.5">
                  <SectionLabel className="!px-0" trailing={`${held.length} of ${MAX_CORNERSTONES}`}>Cornerstones</SectionLabel>
                  {held.length === 0 ? <p className="font-ui text-ui-sm text-ink-muted">None taken</p> : held.map(id => <button key={id} type="button" onClick={() => show(id)} className="text-left font-ui text-ui-sm font-semibold text-ink-strong hover:text-cyan-200">{nodes[id].name}</button>)}
                </section>
                {TREE_TOPICS.map(topic => {
                  const inTopic = Object.fromEntries(Object.entries(now).filter(([key]) => treeKeyDef(key as TreeKey).topic === topic)) as TreeEffects;
                  return Object.keys(inTopic).length > 0 && <section key={topic} className="flex flex-col gap-1.5"><SectionLabel className="!px-0">{topic}</SectionLabel><EffectList effects={inTopic} /></section>;
                })}
                {spentIds.length > 0 && (
                  <ActionButton size="sm" tone={clearing ? 'danger' : 'ghost'} className="self-start" onClick={() => {
                    if (clearing) clear(path);
                    setClearing(!clearing);
                  }}>{clearing ? `Yes, take back all ${points(spentIds.length)}` : 'Take back everything'}</ActionButton>
                )}
              </>
            )}
          </div>
        </div>

        <section aria-label="Skill picked" className="flex max-h-[55%] shrink-0 flex-col gap-3 border-t border-surface-600/60 bg-[#0d1424] px-4 py-3">
          <div className="flex min-h-0 flex-col gap-2 overflow-y-auto">
            <div>
              <p className="font-ui text-ui-xs font-semibold" style={{ color: content.color }}>
                {isStart(shape, picked) ? 'Start' : KIND_NAME[node.kind]}{node.cluster >= 0 ? ` · ${clusterName(content, node.cluster)}, ${shape.clusters[node.cluster].filter(id => taken.has(id)).length} of ${shape.clusters[node.cluster].length} taken` : isStart(shape, picked) ? '' : ` · ${content.regions[node.region].name}`}
              </p>
              <h2 className="font-ui text-ui-lg font-semibold text-ink-strong">{isStart(shape, picked) ? content.regions[node.region].name : node.name}</h2>
            </div>
            {beginning || picked === start
              ? <p className="font-ui text-ui-sm text-ink">{picked === start ? 'Your build starts here. It gives nothing by itself.' : `Leads to ${content.regions[node.region].clusters.map(cluster => cluster.name).join(', ')}. Every other region can be reached from here too.`}</p>
              : <EffectList effects={node.effects} now={now} next={nextEffects} />}
            {waiting && !beginning && picked !== start && <p className="font-ui text-ui-xs text-amber-200">{waiting}.</p>}
            {route.length > 0 && !beginning && (
              <dl className="flex flex-col gap-1">
                <Fact label="Cost" value={travel > 0 ? `${points(route.length)}, ${travel} on travel` : points(route.length)} />
                <Fact label="Points to spend" value={blocker ? `${score.left}` : `${score.left} → ${score.left - route.length}`} />
              </dl>
            )}
            {onTheWay && !beginning && (
              <details className="font-ui text-ui-xs text-ink-muted">
                <summary className="cursor-pointer hover:text-ink">What the {points(route.length - 1)} on the way give</summary>
                <div className="pt-1.5"><EffectList effects={onTheWay} /></div>
              </details>
            )}
            {lost.length > 1 && <dl><Fact label="Also lost, they hang on it" value={points(lost.length - 1)} tone="text-amber-200" /></dl>}
          </div>
          {picked === start
            ? <ActionButton className="w-full" disabled>You start here</ActionButton>
            : beginning
              ? <ActionButton tone="solid" className="w-full" onClick={() => startTree(path, picked)}>Start here</ActionButton>
              : taken.has(picked)
                ? <ActionButton tone="secondary" className="w-full" onClick={() => takeBack(path, picked)}>Take back {points(lost.length)}</ActionButton>
                : <ActionButton tone="solid" className="w-full" disabled={!!blocker} onClick={() => take(path, picked)}>{blocker ?? `Spend ${points(route.length)}`}</ActionButton>}
        </section>
      </aside>
    </div>
  );
}
