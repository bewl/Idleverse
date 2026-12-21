import { isScenePanel, useUiStore } from '@/stores/uiStore';
import { useGameStore } from '@/stores/gameStore';
import { buildHqCards } from '@/game/selectors/hq';
import { HOME_ICON_PATH, findDockItem } from '@/ui/shell/dockConfig';
import { useDockUnlocks } from '@/ui/shell/useDockUnlocks';

interface DockRailProps {
  orientation: 'vertical' | 'horizontal';
}

function RailButton({ label, aria, iconPath, active, badge, onClick }: { label: string; aria: string; iconPath: string; active: boolean; badge: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className={`shell-rail-btn ${active ? 'shell-rail-btn--active' : ''}`}
      aria-pressed={active}
      aria-label={aria}
      onClick={onClick}
    >
      <span className="relative flex">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d={iconPath} />
        </svg>
        {badge && <span aria-hidden="true" className="absolute -right-[5px] -top-[3px] h-2 w-2 rounded-full bg-amber-400 shadow-[0_0_0_2px_#05070d]" />}
      </span>
      <span>{label}</span>
    </button>
  );
}

/** <summary>The main actions: a column beside the map on wide screens, a tab bar along the bottom on phones with Home first.</summary> */
export function DockRail({ orientation }: DockRailProps) {
  const activePanel = useUiStore(s => s.activePanel);
  const scenePanel = useUiStore(s => s.scenePanel);
  const navigate = useUiStore(s => s.navigate);
  const closeDock = useUiStore(s => s.closeDock);
  const needsYou = useGameStore(s => buildHqCards(s.state).filter(card => card.needsYou).map(card => card.id).join(' '));
  const { items, isUnlocked } = useDockUnlocks();
  const activeItemId = findDockItem(activePanel)?.id ?? null;
  const phone = orientation === 'horizontal';
  const homeActive = isScenePanel(activePanel) && scenePanel === 'overview';

  return (
    <nav
      aria-label="Main actions"
      className={phone ? 'shell-rail shell-rail--horizontal' : 'shell-rail shell-rail--vertical'}
    >
      {phone && (
        <RailButton
          label="Home"
          aria="Home"
          iconPath={HOME_ICON_PATH}
          active={homeActive}
          badge={false}
          onClick={() => {
            closeDock();
            navigate('overview');
          }}
        />
      )}
      {items.map(item => {
        const isActive = item.id === activeItemId;
        const target = item.panels.find(isUnlocked);
        const badge = needsYou.split(' ').includes(item.id);
        return (
          <RailButton
            key={item.id}
            label={item.label}
            aria={`${item.label}: ${item.description}${badge ? ', needs you' : ''}`}
            iconPath={item.iconPath}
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
