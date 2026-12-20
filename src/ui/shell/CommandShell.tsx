import { useEffect, useRef, useState } from 'react';
import { isScenePanel, useUiStore } from '@/stores/uiStore';
import { playUiNavigate } from '@/game/audio/soundEvents';
import { StarField } from '@/ui/effects/StarField';
import { ResourceBar } from '@/ui/panels/ResourceBar';
import { DevPanel } from '@/ui/dev/DevPanel';
import { useResponsiveViewport } from '@/ui/hooks/useResponsiveViewport';
import { DockPanel } from '@/ui/shell/DockPanel';
import { DockRail } from '@/ui/shell/DockRail';
import { ToastLayer } from '@/ui/shell/NotificationLayer';
import { OfflineSummaryBanner } from '@/ui/shell/OfflineSummaryBanner';
import { SceneLayer } from '@/ui/shell/SceneLayer';
import { TopBar } from '@/ui/shell/TopBar';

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
  const viewport = useResponsiveViewport();
  const didMountRef = useRef(false);

  const dockPanelId = isScenePanel(activePanel) ? null : activePanel;
  const phone = viewport.isPhone;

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
      if (useUiStore.getState().notificationDrawerOpen) return;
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
      <TopBar compact={phone} devOpen={devOpen} onToggleDev={() => setDevOpen(open => !open)} />

      <div className="relative flex min-h-0 flex-1">
        {!phone && <DockRail orientation="vertical" />}
        <main className="relative min-w-0 flex-1 overflow-hidden">
          <SceneLayer scene={scenePanel} />
          {dockPanelId && <DockPanel panelId={dockPanelId} fullscreen={phone} />}
          <OfflineSummaryBanner />
          <ToastLayer />
        </main>
      </div>

      <ResourceBar />
      {phone && <DockRail orientation="horizontal" />}

      {import.meta.env.DEV && <DevPanel open={devOpen} onToggle={() => setDevOpen(open => !open)} />}
    </div>
  );
}
