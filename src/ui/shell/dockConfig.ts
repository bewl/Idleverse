import type { PanelId, ScenePanelId } from '@/stores/uiStore';
import type { HqCard } from '@/game/selectors/hq';

export interface DockPanelEntry {
  panelId: Exclude<PanelId, ScenePanelId>;
  label: string;
  unlockKeys: string[];
}

export interface DockItem {
  id: HqCard['id'];
  label: string;
  description: string;
  iconPath: string;
  panels: DockPanelEntry[];
}

export interface SceneEntry {
  panelId: ScenePanelId;
  label: string;
}

export const DOCK_ITEMS: DockItem[] = [
  {
    id: 'command',
    label: 'Command',
    description: 'fleets',
    iconPath: 'M3 12 9 7h9l3 5-3 5H9z M9 7v10',
    panels: [{ panelId: 'fleet', label: 'Fleets', unlockKeys: ['system-fleet'] }],
  },
  {
    id: 'produce',
    label: 'Produce',
    description: 'industry',
    iconPath: 'M3 20V10l5 3V10l5 3V6l8 4v10z',
    panels: [
      { panelId: 'manufacturing', label: 'Production', unlockKeys: ['system-reprocessing', 'system-manufacturing'] },
      { panelId: 'mining', label: 'Mining', unlockKeys: ['system-mining'] },
    ],
  },
  {
    id: 'earn',
    label: 'Earn',
    description: 'market and hauling',
    iconPath: 'M4 17 9 11l4 3 7-8 M15 6h5v5',
    panels: [{ panelId: 'market', label: 'Market', unlockKeys: ['system-market'] }],
  },
  {
    id: 'grow',
    label: 'Grow',
    description: 'skills',
    iconPath: 'M12 20V8 M7 13l5-5 5 5 M5 4h14',
    panels: [{ panelId: 'skills', label: 'Skills', unlockKeys: ['system-skills'] }],
  },
];

/** <summary>The house outline used for the phone tab that returns to HQ.</summary> */
export const HOME_ICON_PATH = 'M4 11 12 4l8 7v9H4z M10 20v-5h4v5';

export const SCENES: SceneEntry[] = [
  { panelId: 'starmap', label: 'Galaxy' },
  { panelId: 'system', label: 'System' },
  { panelId: 'overview', label: 'HQ' },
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
const DOCKED_PANELS: ReadonlySet<PanelId> = new Set<PanelId>(['fleet', 'manufacturing', 'reprocessing', 'market', 'skills', 'inbox']);

/** <summary>True for panels built on the new frame: fixed width, own header, map kept visible beside them on wide screens.</summary> */
export function isDockedPanel(panelId: PanelId): boolean {
  return DOCKED_PANELS.has(panelId);
}
