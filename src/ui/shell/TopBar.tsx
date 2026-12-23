import wordmark from '@/assets/logo/idleverse-wordmark-small.svg';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { SCENES, type MapSceneId } from '@/ui/shell/dockConfig';
import { InboxButton } from '@/ui/shell/NotificationLayer';
import { SettingsMenu } from '@/ui/shell/SettingsMenu';
import { ActionButton, Segmented, cx } from '@/ui/primitives';
import { CreditsReadout } from '@/ui/shell/CreditsReadout';
import { useActivitySnapshot } from '@/ui/shell/useActivitySnapshot';

function ActivityButton({ onOpen }: { onOpen: () => void }) {
  const { timers, attention } = useActivitySnapshot();
  return (
    <ActionButton size="sm" tone={attention.length > 0 ? 'primary' : 'secondary'} onClick={onOpen} aria-label={`Activity, ${timers.length} running, ${attention.length} need attention`}>
      <span className="font-num">{timers.length}</span>
    </ActionButton>
  );
}

const SCENE_OPTIONS = SCENES.map(scene => ({ value: scene.panelId, label: scene.label }));

interface TopBarProps {
  compact: boolean;
  devOpen: boolean;
  onToggleDev: () => void;
  onOpenActivity?: () => void;
}

export function TopBar({ compact, devOpen, onToggleDev, onOpenActivity }: TopBarProps) {
  const scenePanel = useUiStore(s => s.scenePanel);
  const navigate = useUiStore(s => s.navigate);
  const enterSystem = useUiStore(s => s.enterSystem);
  const leaveSystem = useUiStore(s => s.leaveSystem);

  const openScene = (panel: MapSceneId) => {
    const { activePanel, scenePanel: from, panelStates } = useUiStore.getState();
    const systemId = panelStates.system.viewingSystemId ?? useGameStore.getState().state.galaxy.currentSystemId;
    if (panel === 'system' && activePanel === 'starmap') enterSystem(systemId);
    else if (panel === 'starmap' && from === 'system') leaveSystem(systemId);
    else navigate(panel);
  };

  return (
    <header className="shell-topbar">
      <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-5">
        {!compact && <img src={wordmark} alt="Idleverse" draggable={false} className="h-[18px] w-auto shrink-0 select-none" />}
        <CreditsReadout compact={compact} />
      </div>

      <div className={cx('flex justify-center', compact && 'order-3 w-full')}>
        <Segmented label="Map scale" options={SCENE_OPTIONS} value={scenePanel === 'overview' ? null : scenePanel} onChange={openScene} />
      </div>

      <div className="flex flex-1 items-center justify-end gap-2">
        {onOpenActivity && <ActivityButton onOpen={onOpenActivity} />}
        <InboxButton />
        {import.meta.env.DEV && (
          <ActionButton
            size="sm"
            aria-pressed={devOpen}
            className={cx(devOpen && 'border-amber-500/60 text-amber-300')}
            onClick={onToggleDev}
            title="Dev admin panel (Ctrl+`)"
          >
            Dev
          </ActionButton>
        )}
        <SettingsMenu />
      </div>
    </header>
  );
}
