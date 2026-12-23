import type { NotificationEntry } from '@/types/game.types';
import type { InboxView } from '@/stores/uiStore';
import { systemById } from '@/game/galaxy/jumpGraph';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';

/** <summary>The messages a given inbox view shows.</summary> */
export function filterNotifications(entries: NotificationEntry[], view: InboxView, showArchived: boolean): NotificationEntry[] {
  return entries.filter((entry) => {
    if (!showArchived && entry.archivedAt) return false;
    if (view === 'unread') return !entry.readAt;
    if (view === 'alerts') return entry.kind === 'alert';
    if (view === 'messages') return entry.kind === 'message';
    return true;
  });
}

/** <summary>Messages not yet read or archived.</summary> */
export function getUnreadNotificationCount(entries: NotificationEntry[]): number {
  return entries.filter(entry => !entry.archivedAt && !entry.readAt).length;
}

/** <summary>The system a message is about, or null when it is not about one system.</summary> */
export function notificationPlace(entry: NotificationEntry, seed: number): string | null {
  if (entry.focusTarget?.entityType !== 'system') return null;
  return systemById(generateGalaxy(seed), entry.focusTarget.entityId)?.name ?? null;
}

/** <summary>How long ago a message arrived, as 12s, 4m, 3h or 2d ago.</summary> */
export function formatNotificationAge(createdAt: number, now = Date.now()): string {
  const elapsedSeconds = Math.max(0, Math.floor((now - createdAt) / 1000));
  if (elapsedSeconds < 60) return `${elapsedSeconds}s ago`;
  const elapsedMinutes = Math.floor(elapsedSeconds / 60);
  if (elapsedMinutes < 60) return `${elapsedMinutes}m ago`;
  const elapsedHours = Math.floor(elapsedMinutes / 60);
  if (elapsedHours < 24) return `${elapsedHours}h ago`;
  const elapsedDays = Math.floor(elapsedHours / 24);
  return `${elapsedDays}d ago`;
}
