import { useUiStore, type ScenePanelId } from '@/stores/uiStore';
import { useGameStore } from '@/stores/gameStore';
import { GalaxyScene } from '@/ui/scene/galaxy/GalaxyScene';
import { SystemView } from '@/ui/scene/system/SystemView';
import { HqView } from '@/ui/features/hq/HqView';

interface SceneLayerProps {
  scene: ScenePanelId;
}

/** <summary>The main scene. The galaxy stays on the page under a system, and a system appears over the galaxy while the camera is close to its star, so zooming between them never swaps screens.</summary> */
export function SceneLayer({ scene }: SceneLayerProps) {
  const galaxyReady = useGameStore(s => !!s.state.galaxy);
  const openSystemId = useUiStore(s => s.openSystemId);
  const inSystem = scene === 'system';
  return (
    <div className="absolute inset-0">
      <div className="absolute inset-0" style={{ display: scene === 'overview' ? 'none' : 'block' }}>
        {galaxyReady && <GalaxyScene />}
      </div>
      {(inSystem || (scene === 'starmap' && openSystemId)) && (
        <div className={inSystem ? 'absolute inset-0' : 'pointer-events-none absolute inset-0'} aria-hidden={!inSystem}>
          <SystemView />
        </div>
      )}
      {scene === 'overview' && (
        <HqView />
      )}
    </div>
  );
}
