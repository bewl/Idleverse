import type { ReactNode } from 'react';
import { useUiStore, type PanelId, type ScenePanelId } from '@/stores/uiStore';
import { FleetsPanel } from '@/ui/features/fleets/FleetsPanel';
import { InboxPanel } from '@/ui/panels/InboxPanel';
import { ManufacturingPanel } from '@/ui/panels/ManufacturingPanel';
import { MarketPanel } from '@/ui/panels/MarketPanel';
import { MiningPanel } from '@/ui/panels/MiningPanel';
import { ReprocessingPanel } from '@/ui/panels/ReprocessingPanel';
import { SkillsPanel } from '@/ui/panels/SkillsPanel';
import { findDockItem, isDockedPanel } from '@/ui/shell/dockConfig';
import { useDockUnlocks } from '@/ui/shell/useDockUnlocks';
import { ActionButton, CloseIcon, IconButton, Segmented, cx } from '@/ui/primitives';

type DockPanelId = Exclude<PanelId, ScenePanelId>;

const PANEL_CONTENT: Record<DockPanelId, () => ReactNode> = {
  fleet: () => <FleetsPanel />,
  inbox: () => <InboxPanel />,
  manufacturing: () => <ManufacturingPanel />,
  market: () => <MarketPanel />,
  mining: () => <MiningPanel />,
  reprocessing: () => <ReprocessingPanel />,
  skills: () => <SkillsPanel />,
};

const FULL_HEIGHT_PANELS: ReadonlySet<DockPanelId> = new Set<DockPanelId>(['skills']);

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

  if (isDockedPanel(panelId)) {
    return (
      <section
        aria-label={item?.label ?? 'Panel'}
        className={cx('shell-panel shell-dock-panel shell-dock-panel--docked', fullscreen && 'shell-dock-panel--fullscreen')}
      >
        {PANEL_CONTENT[panelId]()}
      </section>
    );
  }

  return (
    <section
      aria-label={item?.label ?? 'Panel'}
      className={cx('shell-panel shell-dock-panel', fullscreen && 'shell-dock-panel--fullscreen')}
    >
      <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-surface-600/60 px-4 py-2.5">
        <h1 className="font-ui text-ui-lg font-semibold text-ink-strong">{item?.label ?? 'Panel'}</h1>
        {tabs.length > 1 && (
          <Segmented
            mode="tabs"
            label={`${item?.label ?? 'Panel'} sections`}
            options={tabs.map(tab => ({ value: tab.panelId, label: tab.label }))}
            value={panelId}
            onChange={navigate}
          />
        )}
        <div className="ml-auto flex items-center gap-2">
          {canGoBack && (
            <ActionButton size="sm" tone="ghost" onClick={goBack}>
              Back
            </ActionButton>
          )}
          <IconButton label="Close panel" onClick={closeDock}>
            <CloseIcon />
          </IconButton>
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
