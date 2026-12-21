import { useCallback, useEffect, useMemo } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { IconButton } from '@/ui/primitives';
import { NotificationToastStack } from '@/ui/components/NotificationCenter';
import { getUnreadNotificationCount } from '@/ui/components/notificationFormat';

function useOpenNotificationSource() {
  const notifications = useGameStore(s => s.state.notifications.entries);
  const markNotificationRead = useGameStore(s => s.markNotificationRead);
  const navigate = useUiStore(s => s.navigate);
  const setPanelState = useUiStore(s => s.setPanelState);
  const dismissNotificationToast = useUiStore(s => s.dismissNotificationToast);

  return useCallback((notificationId: string) => {
    const entry = notifications.find(candidate => candidate.id === notificationId);
    if (!entry) return;

    markNotificationRead(entry.id);
    dismissNotificationToast(entry.id);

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
  }, [dismissNotificationToast, markNotificationRead, navigate, notifications, setPanelState]);
}

/** <summary>The top bar inbox button: opens the Inbox panel, with a dot while anything is unread.</summary> */
export function InboxButton() {
  const unreadCount = useGameStore(s => getUnreadNotificationCount(s.state.notifications.entries));
  const inboxOpen = useUiStore(s => s.activePanel === 'inbox');
  const navigate = useUiStore(s => s.navigate);
  const closeDock = useUiStore(s => s.closeDock);

  return (
    <IconButton
      label={`Inbox, ${unreadCount} unread`}
      active={inboxOpen}
      aria-pressed={inboxOpen}
      className="relative"
      onClick={() => (inboxOpen ? closeDock() : navigate('inbox'))}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 6h16v12H4z" />
        <path d="m4 7 8 6 8-6" />
      </svg>
      {unreadCount > 0 && <span aria-hidden="true" className="absolute right-[7px] top-[7px] h-[7px] w-[7px] rounded-full bg-cyan-400" />}
    </IconButton>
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
