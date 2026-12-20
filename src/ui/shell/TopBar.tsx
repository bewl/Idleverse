import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { playUiSave, unlockAudio } from '@/game/audio/soundEvents';
import { SCENES } from '@/ui/shell/dockConfig';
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
  const corpName = useGameStore(s => s.state.corp.name);
  const saveToStorage = useGameStore(s => s.saveToStorage);
  const scenePanel = useUiStore(s => s.scenePanel);
  const navigate = useUiStore(s => s.navigate);

  const handleSave = async () => {
    await unlockAudio();
    playUiSave();
    saveToStorage();
  };

  return (
    <header className="shell-topbar">
      <div className="flex min-w-0 items-center gap-3">
        <span className="select-none font-ui text-ui-sm font-bold uppercase tracking-[0.18em] text-cyan-400">Idleverse</span>
        {!compact && <span className="truncate font-ui text-ui-sm text-ink-muted">{corpName}</span>}
        <CreditsReadout compact={compact} />
      </div>

      <Segmented label="Map scale" options={SCENE_OPTIONS} value={scenePanel} onChange={navigate} />

      <div className="flex items-center gap-2">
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
        <ActionButton size="sm" onClick={() => { void handleSave(); }}>
          Save
        </ActionButton>
      </div>
    </header>
  );
}
