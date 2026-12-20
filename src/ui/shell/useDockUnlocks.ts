import { useShallow } from 'zustand/react/shallow';
import { useGameStore } from '@/stores/gameStore';
import { DOCK_ITEMS, DOCK_UNLOCK_KEYS, type DockItem, type DockPanelEntry } from '@/ui/shell/dockConfig';

export function useDockUnlocks(): { items: DockItem[]; isUnlocked: (entry: DockPanelEntry) => boolean } {
  const unlockedKeys = useGameStore(useShallow(s => DOCK_UNLOCK_KEYS.filter(key => s.state.unlocks[key])));
  const isUnlocked = (entry: DockPanelEntry) => unlockedKeys.includes(entry.unlockKey);
  const items = DOCK_ITEMS.filter(item => item.panels.some(isUnlocked));
  return { items, isUnlocked };
}
