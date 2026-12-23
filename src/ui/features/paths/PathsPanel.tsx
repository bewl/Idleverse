import { useEffect } from 'react';
import { FOCUS_DEFINITIONS, FOCUS_IDS } from '@/game/focus/focus.config';
import { pathRank } from '@/game/paths/ranks';
import type { PathsTab } from '@/game/selectors/leads';
import { useUiStore } from '@/stores/uiStore';
import { ChartersTab } from '@/ui/features/paths/ChartersTab';
import { ContractsTab } from '@/ui/features/paths/ContractsTab';
import { DesignsTab } from '@/ui/features/paths/DesignsTab';
import { HuntsTab } from '@/ui/features/paths/HuntsTab';
import { RanksSection } from '@/ui/features/paths/RanksSection';
import { SurveyTab } from '@/ui/features/paths/SurveyTab';
import { TradeTab } from '@/ui/features/paths/TradeTab';
import { PathArtContext, PathsContext, usePathsView } from '@/ui/features/paths/pathsContext';
import { DockedHeader, Segmented, cx, type PlaceId } from '@/ui/primitives';

const RANKS_ENTITY = 'path-ranks';

const TABS: ReadonlyArray<{ value: PathsTab; label: string }> = [
  { value: 'ranks', label: 'Ranks' },
  { value: 'contracts', label: 'Contracts' },
  { value: 'hunts', label: 'Hunts' },
  { value: 'survey', label: 'Survey' },
  { value: 'trade', label: 'Trade' },
  { value: 'designs', label: 'Designs' },
  { value: 'charters', label: 'Charters' },
];

const CONTENT: Record<PathsTab, () => JSX.Element> = {
  ranks: RanksSection,
  contracts: ContractsTab,
  hunts: HuntsTab,
  survey: SurveyTab,
  trade: TradeTab,
  designs: DesignsTab,
  charters: ChartersTab,
};

const TAB_ART: Record<PathsTab, PlaceId> = {
  ranks: 'station',
  contracts: 'routes',
  hunts: 'combat',
  survey: 'explore',
  trade: 'routes',
  designs: 'lab',
  charters: 'station',
};

/** <summary>The path ranks and everything they open: contracts, hunts, surveys, trade deals, ship designs and region charters, one tab each.</summary> */
export function PathsPanel() {
  const { view, note } = usePathsView();
  const tab = useUiStore(s => s.panelStates.paths.tab) ?? 'ranks';
  const setPanelState = useUiStore(s => s.setPanelState);
  const showRanks = useUiStore(s => s.focusTarget?.entityId === RANKS_ENTITY);
  useEffect(() => { if (showRanks) setPanelState('paths', { tab: 'ranks' }); }, [setPanelState, showRanks]);
  const Content = CONTENT[tab];
  return (
    <PathsContext.Provider value={view}>
      <div className="flex h-full min-h-0 flex-col">
        <DockedHeader title="Paths" summary={FOCUS_IDS.map(focus => `${FOCUS_DEFINITIONS[focus].name} ${pathRank(view.state, focus)}`).join(' · ')} />
        <div className="px-4 pb-1"><Segmented mode="tabs" dense label="Paths" options={TABS} value={tab} onChange={next => setPanelState('paths', { tab: next })} /></div>
        {note && <p role="status" className={cx('px-5 pt-1 font-ui text-ui-xs', note.ok ? 'text-emerald-300' : 'text-amber-200')}>{note.text}</p>}
        <PathArtContext.Provider value={TAB_ART[tab]}>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-4 pb-6 pt-2.5"><Content /></div>
        </PathArtContext.Provider>
      </div>
    </PathsContext.Provider>
  );
}
