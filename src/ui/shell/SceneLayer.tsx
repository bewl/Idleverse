import type { ScenePanelId } from '@/stores/uiStore';
import { useGameStore } from '@/stores/gameStore';
import { GalaxyScene } from '@/ui/scene/galaxy/GalaxyScene';
import { SystemPanel } from '@/ui/panels/SystemPanel';
import { OverviewPanel } from '@/ui/panels/OverviewPanel';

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
        <div className="h-full">
          <SystemPanel />
        </div>
      )}
      {scene === 'overview' && (
        <div className="h-full overflow-y-auto overscroll-contain">
          <div className="mx-auto w-full max-w-7xl p-3 pb-8 sm:p-4 lg:p-5">
            <OverviewPanel />
          </div>
        </div>
      )}
    </div>
  );
}
