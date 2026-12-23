import type { PanelId, ScenePanelId } from '@/stores/uiStore';
import type { HqCard } from '@/game/selectors/hq';

export interface DockPanelEntry {
  panelId: Exclude<PanelId, ScenePanelId>;
  label: string;
  unlockKeys: string[];
}

export interface DockItem {
  id: HqCard['id'] | 'paths';
  label: string;
  description: string;
  panels: DockPanelEntry[];
}

/** <summary>The scenes shown as maps; HQ is the other scene and opens from the side navigation.</summary> */
export type MapSceneId = Exclude<ScenePanelId, 'overview'>;

export interface SceneEntry {
  panelId: MapSceneId;
  label: string;
}

export const DOCK_ITEMS: DockItem[] = [
  {
    id: 'command',
    label: 'Command',
    description: 'fleets',
    panels: [{ panelId: 'fleet', label: 'Fleets', unlockKeys: ['system-fleet'] }],
  },
  {
    id: 'produce',
    label: 'Produce',
    description: 'industry',
    panels: [
      { panelId: 'manufacturing', label: 'Production', unlockKeys: ['system-reprocessing', 'system-manufacturing'] },
      { panelId: 'mining', label: 'Mining', unlockKeys: ['system-mining'] },
    ],
  },
  {
    id: 'earn',
    label: 'Earn',
    description: 'market, hauling and corporations',
    panels: [
      { panelId: 'market', label: 'Market', unlockKeys: ['system-market'] },
      { panelId: 'corporations', label: 'Corporations', unlockKeys: ['system-market'] },
    ],
  },
  {
    id: 'paths',
    label: 'Paths',
    description: 'contracts, hunts, surveys, credit, ship designs and region charters',
    panels: [{ panelId: 'paths', label: 'Paths', unlockKeys: ['system-fleet'] }],
  },
  {
    id: 'grow',
    label: 'Grow',
    description: 'licences and skill trees',
    panels: [
      { panelId: 'licences', label: 'Licences', unlockKeys: ['system-fleet'] },
      { panelId: 'tree', label: 'Skill trees', unlockKeys: ['system-fleet'] },
    ],
  },
];

export const SCENES: SceneEntry[] = [
  { panelId: 'starmap', label: 'Galaxy' },
  { panelId: 'system', label: 'System' },
];

export const DOCK_UNLOCK_KEYS: string[] = Array.from(
  new Set(DOCK_ITEMS.flatMap(item => item.panels.flatMap(panel => panel.unlockKeys))),
);

const PANEL_ALIASES: Partial<Record<PanelId, PanelId>> = { reprocessing: 'manufacturing' };

export function findDockItem(panelId: PanelId): DockItem | null {
  const target = PANEL_ALIASES[panelId] ?? panelId;
  return DOCK_ITEMS.find(item => item.panels.some(panel => panel.panelId === target)) ?? null;
}

export function findDockPanel(panelId: PanelId): DockPanelEntry | null {
  for (const item of DOCK_ITEMS) {
    const entry = item.panels.find(panel => panel.panelId === panelId);
    if (entry) return entry;
  }
  return null;
}

export const DOCKED_PANEL_WIDTH = 540;
export const SIDE_BY_SIDE_MIN_WIDTH = 1100;
export const DOCK_RAIL_WIDTH = 76;
export const ACTIVITY_RAIL_WIDTH = 300;
const DOCKED_PANELS: ReadonlySet<PanelId> = new Set<PanelId>(['fleet', 'mining', 'manufacturing', 'reprocessing', 'market', 'corporations', 'paths', 'licences', 'inbox']);

/** <summary>True for panels that fill the whole view beside the main actions.</summary> */
export function isWidePanel(panelId: PanelId): boolean {
  return panelId === 'tree';
}

/** <summary>True for panels built on the new frame: fixed width, own header, map kept visible beside them on wide screens.</summary> */
export function isDockedPanel(panelId: PanelId): boolean {
  return DOCKED_PANELS.has(panelId);
}
