import { useEffect, useRef, useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { playUiConfirm, syncAudioSettings, unlockAudio } from '@/game/audio/soundEvents';
import { ThemedIcon } from '@/ui/components/ThemedIcon';

export function SettingsMenu() {
  const [open, setOpen] = useState(false);
  const [wipePending, setWipePending] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  const audioEnabled = useGameStore(s => s.state.settings.audioEnabled);
  const masterVolume = useGameStore(s => s.state.settings.masterVolume);
  const setAudioEnabled = useGameStore(s => s.setAudioEnabled);
  const setMasterVolume = useGameStore(s => s.setMasterVolume);
  const clearSave = useGameStore(s => s.clearSave);
  const navigate = useUiStore(s => s.navigate);
  const closeNotificationDrawer = useUiStore(s => s.closeNotificationDrawer);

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
    closeNotificationDrawer();
    setOpen(false);
    setWipePending(false);
  };

  const volumePercent = Math.round(masterVolume * 100);

  return (
    <div ref={wrapperRef} className="relative">
      <button
        type="button"
        className={`shell-icon-btn ${open ? 'shell-icon-btn--active' : ''}`}
        onClick={() => {
          setOpen(value => !value);
          setWipePending(false);
        }}
        aria-label="Settings"
        aria-expanded={open}
      >
        <ThemedIcon icon="tool" size={18} tone={open ? '#67e8f9' : '#cbd5e1'} interactive />
      </button>

      {open && (
        <div className="shell-popover absolute right-0 top-[calc(100%+0.5rem)] z-[66] w-[min(22rem,calc(100vw-1.5rem))] p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Settings</h2>

          <section className="mt-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">Sound effects</h3>
                <p className="mt-0.5 text-xs text-slate-400">UI cues and master volume.</p>
              </div>
              <button
                type="button"
                className={`min-h-[36px] rounded-lg border px-3 text-xs font-semibold transition-colors ${audioEnabled ? 'border-cyan-500/40 bg-cyan-950/30 text-cyan-100' : 'border-slate-700 bg-slate-900 text-slate-300'}`}
                onClick={() => { void handleToggleAudio(); }}
                aria-pressed={audioEnabled}
              >
                {audioEnabled ? 'On' : 'Off'}
              </button>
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
              <span className="shell-num w-10 text-right text-xs text-slate-300">{volumePercent}%</span>
            </label>
          </section>

          <section className="mt-3 rounded-xl border border-red-500/25 bg-red-950/20 p-3">
            <h3 className="text-sm font-semibold text-red-200">Wipe save</h3>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-300">
              Delete the current save and start over. This cannot be undone.
            </p>
            {wipePending ? (
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  className="min-h-[40px] flex-1 rounded-lg border border-red-500/50 bg-red-950/40 px-3 text-xs font-semibold text-red-100 hover:border-red-400/60"
                  onClick={() => { void handleConfirmWipe(); }}
                >
                  Yes, wipe save
                </button>
                <button
                  type="button"
                  className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs font-semibold text-slate-200"
                  onClick={() => setWipePending(false)}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="mt-3 min-h-[40px] w-full rounded-lg border border-red-500/40 bg-red-950/30 px-3 text-xs font-semibold text-red-200 hover:border-red-400/55"
                onClick={() => setWipePending(true)}
              >
                Wipe save
              </button>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
