import { isScenePanel, useUiStore } from '@/stores/uiStore';
import { useGameStore } from '@/stores/gameStore';
import { buildHqCards } from '@/game/selectors/hq';
import { pointsToSpend } from '@/game/tree/build';
import { NavIcon, type NavIconId } from '@/ui/shell/NavIcon';
import { findDockItem } from '@/ui/shell/dockConfig';
import { useDockUnlocks } from '@/ui/shell/useDockUnlocks';

interface DockRailProps {
  orientation: 'vertical' | 'horizontal';
}

function RailButton({ label, aria, icon, active, badge, onClick }: { label: string; aria: string; icon: NavIconId; active: boolean; badge: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className={`shell-rail-btn ${active ? 'shell-rail-btn--active' : ''}`}
      aria-pressed={active}
      aria-label={aria}
      onClick={onClick}
    >
      <span className="relative flex">
        <NavIcon id={icon} />
        {badge && <span aria-hidden="true" className="absolute -right-[7px] -top-1 h-2 w-2 rounded-full bg-amber-400 shadow-[0_0_0_2px_#05070d]" />}
      </span>
      <span>{label}</span>
    </button>
  );
}

/** <summary>The main actions: a column beside the map on wide screens, a tab bar along the bottom on phones. HQ comes first in both.</summary> */
export function DockRail({ orientation }: DockRailProps) {
  const activePanel = useUiStore(s => s.activePanel);
  const scenePanel = useUiStore(s => s.scenePanel);
  const navigate = useUiStore(s => s.navigate);
  const openHq = useUiStore(s => s.openHq);
  const closeDock = useUiStore(s => s.closeDock);
  const needsYou = useGameStore(s => buildHqCards(s.state).filter(card => card.needsYou).map(card => card.id).join(' '));
  const hasPoints = useGameStore(s => pointsToSpend(s.state) > 0);
  const { items, isUnlocked } = useDockUnlocks();
  const activeItemId = findDockItem(activePanel)?.id ?? null;
  const phone = orientation === 'horizontal';
  const hqActive = isScenePanel(activePanel) && scenePanel === 'overview';

  return (
    <nav
      aria-label="Main actions"
      className={phone ? 'shell-rail shell-rail--horizontal' : 'shell-rail shell-rail--vertical'}
    >
      <RailButton
        label="HQ"
        aria="HQ: your corporation at a glance"
        icon="hq"
        active={hqActive}
        badge={false}
        onClick={() => {
          if (hqActive) return openHq([]);
          closeDock();
          navigate('overview');
        }}
      />
      {items.map(item => {
        const isActive = item.id === activeItemId;
        const pointsHere = item.id === 'grow' && hasPoints;
        const target = (pointsHere && item.panels.find(panel => panel.panelId === 'tree' && isUnlocked(panel))) || item.panels.find(isUnlocked);
        const badge = pointsHere || needsYou.split(' ').includes(item.id);
        return (
          <RailButton
            key={item.id}
            label={item.label}
            aria={`${item.label}: ${item.description}${badge ? ', needs you' : ''}`}
            icon={item.id}
            active={isActive}
            badge={badge}
            onClick={() => {
              if (isActive) {
                closeDock();
                return;
              }
              if (target) navigate(target.panelId);
            }}
          />
        );
      })}
    </nav>
  );
}
