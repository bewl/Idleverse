import type { PanelId, ScenePanelId } from '@/stores/uiStore';
import type { ThemedIconName } from '@/ui/components/ThemedIcon';

export interface DockPanelEntry {
  panelId: Exclude<PanelId, ScenePanelId>;
  label: string;
  unlockKey: string;
}

export interface DockItem {
  id: string;
  label: string;
  icon: ThemedIconName;
  panels: DockPanelEntry[];
}

export interface SceneEntry {
  panelId: ScenePanelId;
  label: string;
}

export const DOCK_ITEMS: DockItem[] = [
  {
    id: 'fleets',
    label: 'Fleets',
    icon: 'fleet',
    panels: [{ panelId: 'fleet', label: 'Fleets', unlockKey: 'system-fleet' }],
  },
  {
    id: 'industry',
    label: 'Industry',
    icon: 'manufacturing',
    panels: [
      { panelId: 'mining', label: 'Mining', unlockKey: 'system-mining' },
      { panelId: 'reprocessing', label: 'Refining', unlockKey: 'system-reprocessing' },
      { panelId: 'manufacturing', label: 'Manufacturing', unlockKey: 'system-manufacturing' },
    ],
  },
  {
    id: 'market',
    label: 'Market',
    icon: 'market',
    panels: [{ panelId: 'market', label: 'Market', unlockKey: 'system-market' }],
  },
  {
    id: 'skills',
    label: 'Skills',
    icon: 'skills',
    panels: [{ panelId: 'skills', label: 'Skill Queue', unlockKey: 'system-skills' }],
  },
  {
    id: 'inbox',
    label: 'Inbox',
    icon: 'inbox',
    panels: [{ panelId: 'inbox', label: 'Inbox', unlockKey: 'system-mining' }],
  },
];

export const SCENES: SceneEntry[] = [
  { panelId: 'starmap', label: 'Galaxy' },
  { panelId: 'system', label: 'System' },
  { panelId: 'overview', label: 'HQ' },
];

export const DOCK_UNLOCK_KEYS: string[] = Array.from(
  new Set(DOCK_ITEMS.flatMap(item => item.panels.map(panel => panel.unlockKey))),
);

export function findDockItem(panelId: PanelId): DockItem | null {
  return DOCK_ITEMS.find(item => item.panels.some(panel => panel.panelId === panelId)) ?? null;
}

export function findDockPanel(panelId: PanelId): DockPanelEntry | null {
  for (const item of DOCK_ITEMS) {
    const entry = item.panels.find(panel => panel.panelId === panelId);
    if (entry) return entry;
  }
  return null;
}

export const DOCKED_PANEL_WIDTH = 780;
export const SIDE_BY_SIDE_MIN_WIDTH = 1280;
const DOCKED_PANELS: ReadonlySet<PanelId> = new Set<PanelId>(['fleet']);

/** <summary>True for panels built on the new frame: fixed width, own header, map kept visible beside them on wide screens.</summary> */
export function isDockedPanel(panelId: PanelId): boolean {
  return DOCKED_PANELS.has(panelId);
}
