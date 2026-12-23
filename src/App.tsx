import { lazy, Suspense, useEffect, useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { syncAudioSettings, unlockAudio } from '@/game/audio/soundEvents';
import { useNpcTradeWarmup } from '@/game/hooks/useNpcTradeWarmup';
import { CommandShell } from '@/ui/shell/CommandShell';
import { FoundingScreen } from '@/ui/features/founding/FoundingScreen';
import { FullTextLayer } from '@/ui/primitives';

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
  const awaitingFounding = useGameStore(s => s.state.corp.awaitingFounding ?? false);
  const [loaded, setLoaded] = useState(false);
  const playing = loaded && !awaitingFounding;

  // Load save on mount (also processes offline progress)
  useEffect(() => {
    loadFromStorage();
    setLoaded(true);
  }, [loadFromStorage]);

  useNpcTradeWarmup();

  // 1-second simulation tick (DEV: scaled by devTimeScale)
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      const scale = import.meta.env.DEV ? useUiStore.getState().devTimeScale : 1;
      tick(scale);
    }, 1000);
    return () => clearInterval(id);
  }, [playing, tick]);

  useEffect(() => {
    if (!playing || typeof window === 'undefined' || typeof document === 'undefined') return;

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
  }, [playing, reconcileElapsedTime]);

  // Auto-save
  useEffect(() => {
    if (!playing || !autoSave) return;
    const id = setInterval(() => saveToStorage(), autoSaveInterval);
    return () => clearInterval(id);
  }, [playing, autoSave, autoSaveInterval, saveToStorage]);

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
        <FullTextLayer />
      </Suspense>
    );
  }

  return (
    <>
      {loaded && (awaitingFounding ? <FoundingScreen /> : <CommandShell />)}
      <FullTextLayer />
    </>
  );
}

export default App;
