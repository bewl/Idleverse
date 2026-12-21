import { useEffect, useRef, useState } from 'react';
import { useNetWorthSampler } from '@/ui/hooks/useNetWorthHistory';
import { isScenePanel, useUiStore } from '@/stores/uiStore';
import { playUiNavigate } from '@/game/audio/soundEvents';
import { StarField } from '@/ui/effects/StarField';
import { DevPanel } from '@/ui/dev/DevPanel';
import { useResponsiveViewport } from '@/ui/hooks/useResponsiveViewport';
import { DockPanel } from '@/ui/shell/DockPanel';
import { DockRail } from '@/ui/shell/DockRail';
import { ToastLayer } from '@/ui/shell/NotificationLayer';
import { ReturnSummary } from '@/ui/features/return/ReturnSummary';
import { TutorialLayer } from '@/ui/shell/TutorialLayer';
import { SceneLayer } from '@/ui/shell/SceneLayer';
import { TopBar } from '@/ui/shell/TopBar';
import { ActivityContent, ActivityRail } from '@/ui/shell/ActivityRail';
import { Sheet } from '@/ui/primitives';
import { DOCKED_PANEL_WIDTH, SIDE_BY_SIDE_MIN_WIDTH, isDockedPanel } from '@/ui/shell/dockConfig';

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

export function CommandShell() {
  const activePanel = useUiStore(s => s.activePanel);
  const scenePanel = useUiStore(s => s.scenePanel);
  const focusEntityId = useUiStore(s => s.focusTarget?.entityId ?? null);
  const closeDock = useUiStore(s => s.closeDock);
  const [devOpen, setDevOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const viewport = useResponsiveViewport();
  useNetWorthSampler();
  const didMountRef = useRef(false);

  const dockPanelId = isScenePanel(activePanel) ? null : activePanel;
  const phone = viewport.isPhone;
  const [railCollapsed, setRailCollapsed] = useState(() => !viewport.isDesktop);
  const sceneBesideDock = !!dockPanelId && !phone && isDockedPanel(dockPanelId) && viewport.width >= SIDE_BY_SIDE_MIN_WIDTH;

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    playUiNavigate();
  }, [activePanel, scenePanel, focusEntityId]);

  useEffect(() => {
    if (!dockPanelId) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || isTypingTarget(event.target)) return;
      if (document.querySelector('.shell-popover')) return;
      closeDock();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [closeDock, dockPanelId]);

  return (
    <div
      className="shell-root"
      data-viewport={phone ? 'phone' : viewport.isTablet ? 'tablet' : 'desktop'}
      data-input-mode={viewport.isCoarsePointer ? 'coarse' : 'fine'}
    >
      <StarField />
      <TopBar
        compact={phone}
        devOpen={devOpen}
        onToggleDev={() => setDevOpen(open => !open)}
        onOpenActivity={phone ? () => setActivityOpen(true) : undefined}
      />

      <div className="relative flex min-h-0 flex-1">
        {!phone && <DockRail orientation="vertical" />}
        <main className="relative min-w-0 flex-1 overflow-hidden">
          <div className="absolute inset-y-0 right-0" style={{ left: sceneBesideDock ? DOCKED_PANEL_WIDTH + 12 : 0 }}>
            <SceneLayer scene={scenePanel} />
          </div>
          {dockPanelId && <DockPanel panelId={dockPanelId} fullscreen={phone} />}
          <ReturnSummary />
          <ToastLayer />
          {phone && (
            <Sheet open={activityOpen} onClose={() => setActivityOpen(false)} title="Activity" side="bottom">
              <ActivityContent onNavigate={() => setActivityOpen(false)} />
            </Sheet>
          )}
        </main>
        {!phone && <ActivityRail collapsed={railCollapsed} onToggle={() => setRailCollapsed(value => !value)} />}
      </div>

      {phone && <DockRail orientation="horizontal" />}

      <TutorialLayer />

      {import.meta.env.DEV && <DevPanel open={devOpen} onToggle={() => setDevOpen(open => !open)} />}
    </div>
  );
}
