import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { ThemedIcon } from '@/ui/components/ThemedIcon';
import { IconButton } from '@/ui/primitives';
import { NotificationDrawer, NotificationToastStack, getUnreadNotificationCount } from '@/ui/components/NotificationCenter';

function useOpenNotificationSource() {
  const notifications = useGameStore(s => s.state.notifications.entries);
  const markNotificationRead = useGameStore(s => s.markNotificationRead);
  const navigate = useUiStore(s => s.navigate);
  const setPanelState = useUiStore(s => s.setPanelState);
  const dismissNotificationToast = useUiStore(s => s.dismissNotificationToast);
  const closeNotificationDrawer = useUiStore(s => s.closeNotificationDrawer);

  return useCallback((notificationId: string) => {
    const entry = notifications.find(candidate => candidate.id === notificationId);
    if (!entry) return;

    markNotificationRead(entry.id);
    dismissNotificationToast(entry.id);
    closeNotificationDrawer();

    if (entry.focusTarget) {
      navigate(entry.focusTarget.panelId, {
        entityType: entry.focusTarget.entityType,
        entityId: entry.focusTarget.entityId,
        panelSection: entry.focusTarget.panelSection,
        parentEntityId: entry.focusTarget.parentEntityId,
      });
      return;
    }

    setPanelState('inbox', { selectedNotificationId: entry.id });
    navigate('inbox');
  }, [closeNotificationDrawer, dismissNotificationToast, markNotificationRead, navigate, notifications, setPanelState]);
}

export function InboxButton() {
  const notifications = useGameStore(s => s.state.notifications.entries);
  const galaxySeed = useGameStore(s => s.state.galaxy.seed);
  const markAllNotificationsRead = useGameStore(s => s.markAllNotificationsRead);
  const drawerOpen = useUiStore(s => s.notificationDrawerOpen);
  const toggleDrawer = useUiStore(s => s.toggleNotificationDrawer);
  const closeDrawer = useUiStore(s => s.closeNotificationDrawer);
  const activeView = useUiStore(s => s.panelStates.inbox.activeView ?? 'all');
  const setPanelState = useUiStore(s => s.setPanelState);
  const navigate = useUiStore(s => s.navigate);
  const openSource = useOpenNotificationSource();
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  const unreadCount = useMemo(() => getUnreadNotificationCount(notifications), [notifications]);

  useEffect(() => {
    if (!drawerOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (target && wrapperRef.current?.contains(target)) return;
      closeDrawer();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeDrawer();
    };

    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [closeDrawer, drawerOpen]);

  return (
    <div ref={wrapperRef} className="relative">
      <IconButton
        label={`Notifications, ${unreadCount} unread`}
        active={drawerOpen}
        aria-expanded={drawerOpen}
        className="relative"
        onClick={toggleDrawer}
      >
        <ThemedIcon icon="inbox" size={18} tone={unreadCount > 0 ? '#22d3ee' : '#cbd5e1'} interactive />
        {unreadCount > 0 && (
          <span aria-hidden="true" className="absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-cyan-400 px-1 font-num text-ui-2xs font-bold text-slate-950">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </IconButton>

      {drawerOpen && (
        <div className="absolute right-0 top-[calc(100%+0.5rem)] z-[65]">
          <NotificationDrawer
            entries={notifications}
            galaxySeed={galaxySeed}
            activeView={activeView}
            unreadCount={unreadCount}
            onChangeView={(view) => setPanelState('inbox', { activeView: view })}
            onSelect={(entry) => openSource(entry.id)}
            onOpenInbox={() => {
              closeDrawer();
              navigate('inbox');
            }}
            onMarkAllRead={markAllNotificationsRead}
          />
        </div>
      )}
    </div>
  );
}

export function ToastLayer() {
  const notifications = useGameStore(s => s.state.notifications.entries);
  const galaxySeed = useGameStore(s => s.state.galaxy.seed);
  const activeToasts = useUiStore(s => s.activeToasts);
  const dismissToast = useUiStore(s => s.dismissNotificationToast);
  const pruneToasts = useUiStore(s => s.pruneNotificationToasts);
  const openSource = useOpenNotificationSource();

  useEffect(() => {
    if (activeToasts.length === 0) return;
    const intervalId = window.setInterval(() => pruneToasts(), 1000);
    return () => window.clearInterval(intervalId);
  }, [activeToasts.length, pruneToasts]);

  const toastEntries = useMemo(
    () => activeToasts
      .map(toast => notifications.find(entry => entry.id === toast.notificationId) ?? null)
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null),
    [activeToasts, notifications],
  );

  return (
    <div className="pointer-events-none absolute right-3 top-3 z-[75]">
      <NotificationToastStack
        entries={toastEntries}
        galaxySeed={galaxySeed}
        onOpen={(entry) => openSource(entry.id)}
        onDismiss={dismissToast}
      />
    </div>
  );
}
