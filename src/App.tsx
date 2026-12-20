import { lazy, Suspense, useEffect } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { syncAudioSettings, unlockAudio } from '@/game/audio/soundEvents';
import { CommandShell } from '@/ui/shell/CommandShell';

const PrimitiveGallery = import.meta.env.DEV ? lazy(() => import('@/ui/dev/PrimitiveGallery')) : null;
const showGallery = PrimitiveGallery !== null && new URLSearchParams(window.location.search).has('gallery');

function App() {
  const tick = useGameStore(s => s.tick);
  const loadFromStorage = useGameStore(s => s.loadFromStorage);
  const reconcileElapsedTime = useGameStore(s => s.reconcileElapsedTime);
  const saveToStorage = useGameStore(s => s.saveToStorage);
  const autoSave = useGameStore(s => s.state.settings.autoSave);
  const autoSaveInterval = useGameStore(s => s.state.settings.autoSaveInterval);
  const audioEnabled = useGameStore(s => s.state.settings.audioEnabled);
  const masterVolume = useGameStore(s => s.state.settings.masterVolume);

  // Load save on mount (also processes offline progress)
  useEffect(() => {
    loadFromStorage();
  }, [loadFromStorage]);

  // 1-second simulation tick (DEV: scaled by devTimeScale)
  useEffect(() => {
    const id = setInterval(() => {
      const scale = import.meta.env.DEV ? useUiStore.getState().devTimeScale : 1;
      tick(scale);
    }, 1000);
    return () => clearInterval(id);
  }, [tick]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const reconcileNow = () => {
      reconcileElapsedTime(false);
    };

    const handleVisibilityChange = () => {
      if (!document.hidden) reconcileNow();
    };

    window.addEventListener('focus', reconcileNow);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('focus', reconcileNow);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [reconcileElapsedTime]);

  // Auto-save
  useEffect(() => {
    if (!autoSave) return;
    const id = setInterval(() => saveToStorage(), autoSaveInterval);
    return () => clearInterval(id);
  }, [autoSave, autoSaveInterval, saveToStorage]);

  useEffect(() => {
    syncAudioSettings({ audioEnabled, masterVolume });
  }, [audioEnabled, masterVolume]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const unlock = () => {
      void unlockAudio();
    };

    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  if (showGallery && PrimitiveGallery) {
    return (
      <Suspense fallback={null}>
        <PrimitiveGallery />
      </Suspense>
    );
  }

  return <CommandShell />;
}

export default App;
