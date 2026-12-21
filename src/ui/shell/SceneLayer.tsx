import type { ScenePanelId } from '@/stores/uiStore';
import { useGameStore } from '@/stores/gameStore';
import { GalaxyScene } from '@/ui/scene/galaxy/GalaxyScene';
import { SystemView } from '@/ui/scene/system/SystemView';
import { HqView } from '@/ui/features/hq/HqView';

interface SceneLayerProps {
  scene: ScenePanelId;
}

export function SceneLayer({ scene }: SceneLayerProps) {
  const galaxyReady = useGameStore(s => !!s.state.galaxy);
  return (
    <div className="absolute inset-0">
      <div className="relative h-full" style={{ display: scene === 'starmap' ? 'block' : 'none' }}>
        {galaxyReady && <GalaxyScene />}
      </div>
      {scene === 'system' && (
        <div className="relative h-full">
          <SystemView />
        </div>
      )}
      {scene === 'overview' && (
        <div className="h-full overflow-y-auto overscroll-contain">
          <div className="mx-auto w-full max-w-5xl p-3 pb-8 sm:p-4 lg:p-6">
            <HqView />
          </div>
        </div>
      )}
    </div>
  );
}
