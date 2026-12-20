import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { playUiSave, unlockAudio } from '@/game/audio/soundEvents';
import { SCENES } from '@/ui/shell/dockConfig';
import { InboxButton } from '@/ui/shell/NotificationLayer';
import { SettingsMenu } from '@/ui/shell/SettingsMenu';

interface TopBarProps {
  compact: boolean;
  devOpen: boolean;
  onToggleDev: () => void;
}

export function TopBar({ compact, devOpen, onToggleDev }: TopBarProps) {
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
        <span className="select-none text-sm font-bold uppercase tracking-[0.18em] text-cyan-400">Idleverse</span>
        {!compact && <span className="truncate text-sm text-slate-300">{corpName}</span>}
      </div>

      <div role="group" aria-label="Map scale" className="shell-segmented">
        {SCENES.map(scene => {
          const isActive = scene.panelId === scenePanel;
          return (
            <button
              key={scene.panelId}
              type="button"
              aria-pressed={isActive}
              className={`shell-segmented-btn ${isActive ? 'shell-segmented-btn--active' : ''}`}
              onClick={() => navigate(scene.panelId)}
            >
              {scene.label}
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-2">
        <InboxButton />
        {import.meta.env.DEV && (
          <button
            type="button"
            className={`shell-text-btn ${devOpen ? 'border-amber-500/60 text-amber-300' : ''}`}
            onClick={onToggleDev}
            title="Dev admin panel (Ctrl+`)"
          >
            Dev
          </button>
        )}
        <SettingsMenu />
        <button type="button" className="shell-text-btn" onClick={() => { void handleSave(); }}>
          Save
        </button>
      </div>
    </header>
  );
}
