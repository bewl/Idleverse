import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { historyOf } from '@/game/history/ledger';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { HqBrowse } from '@/ui/features/hq/HqBrowse';
import { HqOverview } from '@/ui/features/hq/HqOverview';
import { HqPageView } from '@/ui/features/hq/HqPageView';
import { HqSearch } from '@/ui/features/hq/HqSearch';
import { HqStripCard } from '@/ui/features/hq/HqStripCard';
import { HqGoContext } from '@/ui/features/hq/hqGo';
import { clock } from '@/ui/features/hq/model/format';
import { browseOf, crumbsOf, HQ_SECTIONS, isTimed, pageOf, sectionOf, stripOf } from '@/ui/features/hq/model/nav';
import { HQ_RANGES, windowOf } from '@/ui/features/hq/model/range';
import { useHqEnv } from '@/ui/features/hq/useHqEnv';
import { cx } from '@/ui/primitives';
import { ChartTipLayer, type Stretch } from '@/ui/primitives/charts';

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400';

const NARROW = 860;
const TIGHT = 960;

/** <summary>HQ: the whole corporation to look through, from the Overview down to one ship or one run. It gives no orders.</summary> */
export function HqView() {
  const { path, range, picked, visitFrom, choices } = useUiStore(s => s.panelStates.overview);
  const setPanelState = useUiStore(s => s.setPanelState);
  const openHq = useUiStore(s => s.openHq);
  const goBack = useUiStore(s => s.goBack);
  const canGoBack = useUiStore(s => s.navigationHistory.length > 0);
  const markHqSeen = useGameStore(s => s.markHqSeen);
  const scroller = useRef<HTMLDivElement>(null);
  const env = useHqEnv(range, useDeferredValue(picked), visitFrom, choices);
  const shownWindow = useMemo(() => windowOf(env.state, range, picked, visitFrom), [env, picked, range, visitFrom]);
  const pageId = path.join('/');

  const arrived = useRef(false);
  useEffect(() => {
    if (!arrived.current) setPanelState('overview', { visitFrom: historyOf(useGameStore.getState().state).seenAt ?? null });
    arrived.current = true;
    markHqSeen();
    return markHqSeen;
  }, [markHqSeen, setPanelState]);

  const [narrow, setNarrow] = useState(false);
  const [tight, setTight] = useState(false);
  const [listFor, setListFor] = useState<string | null>(null);
  useLayoutEffect(() => {
    const frame = scroller.current;
    if (!frame) return undefined;
    const measure = () => { setNarrow(frame.clientWidth < NARROW); setTight(frame.clientWidth < TIGHT); };
    const observer = new ResizeObserver(measure);
    measure();
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);
  const listOpen = !narrow || listFor === pageId;

  useLayoutEffect(() => { scroller.current?.scrollTo(0, 0); }, [pageId]);

  const pick = useCallback((stretch: Stretch) => setPanelState('overview', { range: 'custom', picked: stretch }), [setPanelState]);
  const section = sectionOf(path);
  const timed = isTimed(path);
  const page = useMemo(() => (path.length ? { page: pageOf(env, path), crumbs: crumbsOf(env, path), browse: browseOf(env, path), strip: isTimed(path) ? stripOf(env, path) : null } : null), [env, path]);
  const crumbs = page?.crumbs ?? [];
  const steps = crumbs.length > 2 ? crumbs.filter((_, index) => index !== 1 || path[0] !== section?.views[0].id) : crumbs.slice(0, 1);

  return (
    <HqGoContext.Provider value={openHq}>
      <ChartTipLayer>
        <div ref={scroller} className="h-full overflow-y-auto overscroll-contain bg-surface-950">
          <div className="sticky top-0 z-10 border-b border-surface-600 bg-surface-900">
            <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-x-6 px-5 lg:px-7">
              <nav aria-label="HQ sections" className="flex min-w-0 flex-wrap">
                {[{ id: '', label: 'Overview', go: [] as string[] }, ...HQ_SECTIONS.map(entry => ({ id: entry.id, label: entry.label, go: [entry.views[0].id] }))].map(tab => {
                  const on = (section?.id ?? '') === tab.id;
                  return <button key={tab.id} type="button" aria-current={on ? 'page' : undefined} className={cx('-mb-px whitespace-nowrap border-b-2 pb-[11px] pt-[13px] font-ui font-semibold', tight ? 'px-[7px] text-ui-sm' : 'px-2.5 text-ui-base xl:px-3', FOCUS, on ? 'border-cyan-400 text-ink-strong' : 'border-transparent text-ink-subtle hover:text-ink-strong')} onClick={() => openHq(tab.go)}>{tab.label}</button>;
                })}
              </nav>
              <div className="flex min-w-[200px] max-w-[420px] flex-1 py-1.5"><HqSearch env={env} /></div>
            </div>
          </div>

          <div className="mx-auto flex max-w-[1440px] flex-col gap-4 px-5 pb-12 pt-5 lg:px-7">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
              {path.length > 0 && canGoBack && <button type="button" className={cx('h-10 whitespace-nowrap rounded-xl border border-surface-600 bg-surface-900 px-3.5 font-ui text-ui-sm font-semibold text-ink-strong hover:bg-surface-700', FOCUS)} onClick={goBack}>‹ Back</button>}
              <nav aria-label="Where you are" className="flex min-w-[min(180px,100%)] flex-1 flex-wrap items-baseline gap-x-2 gap-y-1">
                {steps.length === 0 && <h1 className="font-ui text-[20px] font-semibold leading-7 text-ink-strong">{env.state.corp.name}</h1>}
                {steps.map((step, index) => (index === steps.length - 1
                  ? <h1 key={index} className="font-ui text-[20px] font-semibold leading-7 text-ink-strong">{step.label}</h1>
                  : <span key={index} className="flex items-baseline gap-2"><button type="button" className={cx('font-ui text-[15px] text-ink-subtle hover:text-cyan-300', FOCUS)} onClick={() => openHq(step.go)}>{step.label}</button><span className="text-slate-500" aria-hidden="true">/</span></span>))}
              </nav>
              <span className="whitespace-nowrap font-ui text-ui-sm text-ink-subtle">{timed ? `${clock(shownWindow.from, env.now)} to ${clock(shownWindow.to, env.now)}` : `As it is now, ${clock(env.now, env.now)}`}</span>
              {timed && (
                <div role="group" aria-label="Period" className="flex rounded-xl border border-surface-600 bg-surface-900 p-[3px]">
                  {HQ_RANGES.map(option => <button key={option.value} type="button" aria-pressed={range === option.value} className={cx('h-8 whitespace-nowrap rounded-[9px] px-3 font-ui text-ui-sm font-medium', FOCUS, range === option.value ? 'bg-surface-600 text-ink-strong' : 'text-ink-subtle hover:text-ink-strong')} onClick={() => setPanelState('overview', { range: option.value, picked: null })}>{option.label}</button>)}
                </div>
              )}
              {path[0] !== 'report' && <button type="button" className={cx('h-10 whitespace-nowrap rounded-xl border border-[#155e75] bg-[#0b2530] px-4 font-ui text-ui-sm font-semibold text-[#a5f3fc] hover:bg-[#0e3140]', FOCUS)} onClick={() => openHq(['report'])}>Read the report</button>}
            </div>

            {!page || !section ? <HqOverview env={env} picked={shownWindow} onPick={pick} /> : (
              <div className={cx('grid items-start', narrow ? 'gap-4' : 'grid-cols-[200px_minmax(0,1fr)] gap-5 xl:grid-cols-[240px_minmax(0,1fr)]')}>
                {!narrow && <div className="sticky top-[64px] max-h-[calc(100vh-150px)] overflow-y-auto"><HqBrowse groups={page.browse} /></div>}
                <div className="hq-page flex min-w-0 flex-col gap-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <div role="group" aria-label={`Views of ${section.label}`} className="flex max-w-full flex-wrap rounded-xl border border-surface-600 bg-surface-900 p-[3px]">
                      {section.views.map(view => <button key={view.id} type="button" aria-current={path[0] === view.id ? 'page' : undefined} className={cx('h-9 whitespace-nowrap rounded-[9px] px-4 font-ui text-ui-sm font-semibold', FOCUS, path[0] === view.id ? 'bg-surface-600 text-ink-strong' : 'text-ink-subtle hover:text-ink-strong')} onClick={() => openHq([view.id])}>{view.label}</button>)}
                    </div>
                    {narrow && page.browse.length > 0 && <button type="button" aria-expanded={listOpen} className={cx('h-10 whitespace-nowrap rounded-xl border border-surface-600 bg-surface-900 px-3.5 font-ui text-ui-sm font-semibold text-ink-strong hover:bg-surface-700', FOCUS)} onClick={() => setListFor(listOpen ? null : pageId)}>{listOpen ? 'Hide the list' : `List: ${page.browse[0].title}`}</button>}
                  </div>
                  {narrow && listOpen && <div className="max-h-[320px] overflow-y-auto"><HqBrowse groups={page.browse} /></div>}
                  {page.strip && <HqStripCard env={env} strip={page.strip} picked={shownWindow} onPick={pick} />}
                  <HqPageView key={pageId} page={page.page} onChoose={choice => setPanelState('overview', { choices: { ...choices, ...choice } })} />
                </div>
              </div>
            )}
          </div>
        </div>
      </ChartTipLayer>
    </HqGoContext.Provider>
  );
}
