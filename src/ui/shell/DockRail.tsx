import { useUiStore } from '@/stores/uiStore';
import { ThemedIcon } from '@/ui/components/ThemedIcon';
import { findDockItem } from '@/ui/shell/dockConfig';
import { useDockUnlocks } from '@/ui/shell/useDockUnlocks';

interface DockRailProps {
  orientation: 'vertical' | 'horizontal';
}

export function DockRail({ orientation }: DockRailProps) {
  const activePanel = useUiStore(s => s.activePanel);
  const navigate = useUiStore(s => s.navigate);
  const closeDock = useUiStore(s => s.closeDock);
  const { items, isUnlocked } = useDockUnlocks();
  const activeItemId = findDockItem(activePanel)?.id ?? null;

  return (
    <nav
      aria-label="Command panels"
      className={orientation === 'vertical' ? 'shell-rail shell-rail--vertical' : 'shell-rail shell-rail--horizontal'}
    >
      {items.map(item => {
        const isActive = item.id === activeItemId;
        const target = item.panels.find(isUnlocked);
        return (
          <button
            key={item.id}
            type="button"
            className={`shell-rail-btn ${isActive ? 'shell-rail-btn--active' : ''}`}
            aria-pressed={isActive}
            onClick={() => {
              if (isActive) {
                closeDock();
                return;
              }
              if (target) navigate(target.panelId);
            }}
          >
            <ThemedIcon icon={item.icon} size={20} tone={isActive ? '#67e8f9' : '#94a3b8'} interactive />
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
