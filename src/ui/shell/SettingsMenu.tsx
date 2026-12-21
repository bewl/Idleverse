import { useEffect, useRef, useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { playUiConfirm, playUiSave, syncAudioSettings, unlockAudio } from '@/game/audio/soundEvents';
import { ThemedIcon } from '@/ui/components/ThemedIcon';
import { ActionButton, IconButton } from '@/ui/primitives';
import { TUTORIAL_ENABLED, getTutorialProgressSummary, isTutorialActive } from '@/game/progression/tutorialSequence';

export function SettingsMenu() {
  const [open, setOpen] = useState(false);
  const [wipePending, setWipePending] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  const audioEnabled = useGameStore(s => s.state.settings.audioEnabled);
  const masterVolume = useGameStore(s => s.state.settings.masterVolume);
  const setAudioEnabled = useGameStore(s => s.setAudioEnabled);
  const setMasterVolume = useGameStore(s => s.setMasterVolume);
  const clearSave = useGameStore(s => s.clearSave);
  const saveToStorage = useGameStore(s => s.saveToStorage);
  const corpName = useGameStore(s => s.state.corp.name);
  const autoSave = useGameStore(s => s.state.settings.autoSave);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const tutorial = useGameStore(s => s.state.tutorial);
  const tourCounts = useGameStore(s => {
    const summary = getTutorialProgressSummary(s.state);
    return `${summary.completedCount}/${summary.totalCount}`;
  });
  const skipTutorial = useGameStore(s => s.skipTutorial);
  const restartTutorial = useGameStore(s => s.restartTutorial);
  const openTutorialOverlay = useUiStore(s => s.openTutorialOverlay);
  const closeTutorialOverlay = useUiStore(s => s.closeTutorialOverlay);
  const navigate = useUiStore(s => s.navigate);

  useEffect(() => {
    if (!open) return;

    const close = () => {
      setOpen(false);
      setWipePending(false);
    };
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (target && wrapperRef.current?.contains(target)) return;
      close();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };

    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleToggleAudio = async () => {
    const nextEnabled = !audioEnabled;
    syncAudioSettings({ audioEnabled: nextEnabled, masterVolume });
    setAudioEnabled(nextEnabled);
    if (nextEnabled) {
      await unlockAudio();
      playUiConfirm();
    }
  };

  const handleVolumeChange = (nextVolume: number) => {
    syncAudioSettings({ audioEnabled, masterVolume: nextVolume });
    setMasterVolume(nextVolume);
  };

  const handleConfirmWipe = async () => {
    await unlockAudio();
    playUiConfirm();
    clearSave();
    navigate('starmap');
    setOpen(false);
    setWipePending(false);
  };

  const handleSave = async () => {
    await unlockAudio();
    playUiSave();
    saveToStorage();
    setSavedAt(Date.now());
  };

  const volumePercent = Math.round(masterVolume * 100);

  return (
    <div ref={wrapperRef} className="relative">
      <IconButton
        label="Menu"
        active={open}
        aria-expanded={open}
        onClick={() => {
          setOpen(value => !value);
          setWipePending(false);
        }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </IconButton>

      {open && (
        <div className="shell-popover absolute right-0 top-[calc(100%+0.5rem)] z-[66] w-[min(22rem,calc(100vw-1.5rem))] p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="truncate font-ui text-ui-base font-semibold text-ink-strong">{corpName}</h2>
              <p className="font-ui text-ui-xs text-ink-subtle">{savedAt ? 'Saved just now.' : autoSave ? 'The game saves on its own as you play.' : 'Autosave is off.'}</p>
            </div>
            <ActionButton size="sm" onClick={() => { void handleSave(); }}>Save now</ActionButton>
          </div>

          <section className="mt-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-ui text-ui-sm font-semibold text-ink-strong">Sound effects</h3>
                <p className="mt-0.5 font-ui text-ui-xs text-ink-subtle">UI cues and master volume.</p>
              </div>
              <ActionButton
                size="sm"
                tone={audioEnabled ? 'primary' : 'secondary'}
                onClick={() => { void handleToggleAudio(); }}
                aria-pressed={audioEnabled}
              >
                {audioEnabled ? 'On' : 'Off'}
              </ActionButton>
            </div>
            <label className="mt-3 flex items-center gap-3">
              <span className="sr-only">Master volume</span>
              <ThemedIcon icon={audioEnabled ? 'audio-on' : 'audio-off'} size={16} tone={audioEnabled ? '#67e8f9' : '#94a3b8'} interactive />
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={volumePercent}
                onChange={event => handleVolumeChange(Number(event.target.value) / 100)}
                onPointerDown={() => { void unlockAudio(); }}
                className="h-1 w-full accent-cyan-400"
              />
              <span className="w-10 text-right font-num text-ui-xs text-ink-muted">{volumePercent}%</span>
            </label>
          </section>

          {TUTORIAL_ENABLED && !tutorial.completedAt && (
            <section className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div>
                <h3 className="font-ui text-ui-sm font-semibold text-ink-strong">Guided tour</h3>
                <p className="mt-0.5 font-ui text-ui-xs text-ink-subtle">{tourCounts} steps done.</p>
              </div>
              <ActionButton
                size="sm"
                onClick={() => {
                  if (isTutorialActive(tutorial)) {
                    skipTutorial();
                    closeTutorialOverlay();
                  } else {
                    restartTutorial();
                    openTutorialOverlay();
                  }
                  setOpen(false);
                }}
              >
                {isTutorialActive(tutorial) ? 'Skip tour' : 'Resume tour'}
              </ActionButton>
            </section>
          )}

          <section className="mt-3 rounded-xl border border-red-500/25 bg-red-950/20 p-3">
            <h3 className="font-ui text-ui-sm font-semibold text-red-200">Wipe save</h3>
            <p className="mt-0.5 font-ui text-ui-xs text-ink-muted">
              Delete the current save and start over. This cannot be undone.
            </p>
            {wipePending ? (
              <div className="mt-3 flex items-center gap-2">
                <ActionButton tone="danger" className="flex-1" onClick={() => { void handleConfirmWipe(); }}>
                  Yes, wipe save
                </ActionButton>
                <ActionButton onClick={() => setWipePending(false)}>
                  Cancel
                </ActionButton>
              </div>
            ) : (
              <ActionButton tone="danger" className="mt-3 w-full" onClick={() => setWipePending(true)}>
                Wipe save
              </ActionButton>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
