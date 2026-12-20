import type { ReactNode } from 'react';
import { useUiStore, type PanelId, type ScenePanelId } from '@/stores/uiStore';
import { FleetPanel } from '@/ui/panels/FleetPanel';
import { InboxPanel } from '@/ui/panels/InboxPanel';
import { ManufacturingPanel } from '@/ui/panels/ManufacturingPanel';
import { MarketPanel } from '@/ui/panels/MarketPanel';
import { MiningPanel } from '@/ui/panels/MiningPanel';
import { ReprocessingPanel } from '@/ui/panels/ReprocessingPanel';
import { SkillsPanel } from '@/ui/panels/SkillsPanel';
import { findDockItem } from '@/ui/shell/dockConfig';
import { useDockUnlocks } from '@/ui/shell/useDockUnlocks';

type DockPanelId = Exclude<PanelId, ScenePanelId>;

const PANEL_CONTENT: Record<DockPanelId, () => ReactNode> = {
  fleet: () => <FleetPanel />,
  inbox: () => <InboxPanel />,
  manufacturing: () => <ManufacturingPanel />,
  market: () => <MarketPanel />,
  mining: () => <MiningPanel />,
  reprocessing: () => <ReprocessingPanel />,
  skills: () => <SkillsPanel />,
};

const FULL_HEIGHT_PANELS: ReadonlySet<DockPanelId> = new Set<DockPanelId>(['fleet', 'skills']);

interface DockPanelProps {
  panelId: DockPanelId;
  fullscreen: boolean;
}

export function DockPanel({ panelId, fullscreen }: DockPanelProps) {
  const navigate = useUiStore(s => s.navigate);
  const goBack = useUiStore(s => s.goBack);
  const closeDock = useUiStore(s => s.closeDock);
  const canGoBack = useUiStore(s => s.navigationHistory.length > 0);
  const { isUnlocked } = useDockUnlocks();
  const item = findDockItem(panelId);
  const tabs = item?.panels.filter(isUnlocked) ?? [];
  const fullHeight = FULL_HEIGHT_PANELS.has(panelId);

  return (
    <section
      aria-label={item?.label ?? 'Panel'}
      className={`shell-panel shell-dock-panel ${fullscreen ? 'shell-dock-panel--fullscreen' : ''}`}
    >
      <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-slate-700/40 px-4 py-2.5">
        <h1 className="text-base font-semibold text-slate-100">{item?.label ?? 'Panel'}</h1>
        {tabs.length > 1 && (
          <div role="tablist" aria-label={`${item?.label ?? 'Panel'} sections`} className="shell-segmented">
            {tabs.map(tab => (
              <button
                key={tab.panelId}
                type="button"
                role="tab"
                aria-selected={tab.panelId === panelId}
                className={`shell-segmented-btn ${tab.panelId === panelId ? 'shell-segmented-btn--active' : ''}`}
                onClick={() => navigate(tab.panelId)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
        <div className="ml-auto flex items-center gap-2">
          {canGoBack && (
            <button type="button" className="shell-text-btn" onClick={goBack}>
              Back
            </button>
          )}
          <button type="button" className="shell-icon-btn" onClick={closeDock} aria-label="Close panel">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
      </header>
      {fullHeight ? (
        <div className="min-h-0 flex-1 overflow-hidden">{PANEL_CONTENT[panelId]()}</div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="p-3 sm:p-4">{PANEL_CONTENT[panelId]()}</div>
        </div>
      )}
    </section>
  );
}
