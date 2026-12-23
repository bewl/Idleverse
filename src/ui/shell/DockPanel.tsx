import { PathsPanel } from '@/ui/features/paths/PathsPanel';
import type { ReactNode } from 'react';
import { useUiStore, type PanelId, type ScenePanelId } from '@/stores/uiStore';
import { CorporationsPanel } from '@/ui/features/corporations/CorporationsPanel';
import { FleetsPanel } from '@/ui/features/fleets/FleetsPanel';
import { IndustryPanel } from '@/ui/features/industry/IndustryPanel';
import { InboxPanel } from '@/ui/features/inbox/InboxPanel';
import { MarketPanel } from '@/ui/features/market/MarketPanel';
import { MiningPanel } from '@/ui/panels/MiningPanel';
import { LicencesPanel } from '@/ui/features/licences/LicencesPanel';
import { TreePanel } from '@/ui/features/tree/TreePanel';
import { findDockItem, isDockedPanel, isWidePanel } from '@/ui/shell/dockConfig';
import { useDockUnlocks } from '@/ui/shell/useDockUnlocks';
import { ActionButton, CloseIcon, IconButton, Segmented, cx } from '@/ui/primitives';

type DockPanelId = Exclude<PanelId, ScenePanelId>;

const PANEL_CONTENT: Record<DockPanelId, () => ReactNode> = {
  corporations: () => <CorporationsPanel />,
  fleet: () => <FleetsPanel />,
  inbox: () => <InboxPanel />,
  manufacturing: () => <IndustryPanel />,
  market: () => <MarketPanel />,
  mining: () => <MiningPanel />,
  paths: () => <PathsPanel />,
  reprocessing: () => <IndustryPanel />,
  licences: () => <LicencesPanel />,
  tree: () => <TreePanel />,
};

const STANDALONE_LABELS: Partial<Record<DockPanelId, string>> = { inbox: 'Inbox' };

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
  const wide = isWidePanel(panelId);
  const label = item?.label ?? STANDALONE_LABELS[panelId] ?? 'Panel';

  if (isDockedPanel(panelId)) {
    return (
      <section
        aria-label={label}
        className={cx('shell-panel shell-dock-panel shell-dock-panel--docked', fullscreen && 'shell-dock-panel--fullscreen')}
      >
        {PANEL_CONTENT[panelId]()}
      </section>
    );
  }

  return (
    <section
      aria-label={label}
      className={cx('shell-panel shell-dock-panel', wide && 'shell-dock-panel--wide', fullscreen && 'shell-dock-panel--fullscreen')}
    >
      <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-surface-600/60 px-4 py-2.5">
        <h1 className="font-ui text-ui-lg font-semibold text-ink-strong">{label}</h1>
        {tabs.length > 1 && (
          <Segmented
            mode="tabs"
            label={`${label} sections`}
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
      {wide ? PANEL_CONTENT[panelId]() : (
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="p-3 sm:p-4">{PANEL_CONTENT[panelId]()}</div>
        </div>
      )}
    </section>
  );
}
