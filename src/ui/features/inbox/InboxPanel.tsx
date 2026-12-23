import { useMemo } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore, type InboxView } from '@/stores/uiStore';
import type { NotificationEntry, NotificationSeverity } from '@/types/game.types';
import { filterNotifications, formatNotificationAge, getUnreadNotificationCount, notificationPlace } from '@/ui/components/notificationFormat';
import { QuietNote, RosterRow, RosterRowButton } from '@/ui/features/fleets/rosterParts';
import { ActionButton, ArtPicture, DockedHeader, Segmented, Switch, cx, type ArtRef } from '@/ui/primitives';

const SEVERITY_DOT: Record<NotificationSeverity, string> = {
  critical: 'bg-red-400',
  warning: 'bg-amber-400',
  success: 'bg-emerald-400',
  queued: 'bg-violet-400',
  info: 'bg-cyan-400',
};

const CATEGORY_LABELS: Record<NotificationEntry['category'], string> = {
  progression: 'Progression',
  industry: 'Industry',
  fleet: 'Fleet',
  combat: 'Combat',
  exploration: 'Exploration',
  economy: 'Economy',
  faction: 'Faction',
  system: 'System',
};

const CATEGORY_ART: Record<NotificationEntry['category'], ArtRef> = {
  progression: { place: 'forecast' },
  industry: { place: 'factory' },
  fleet: { hull: 'frigate' },
  combat: { place: 'combat' },
  exploration: { place: 'explore' },
  economy: { place: 'routes' },
  faction: { place: 'intel' },
  system: { place: 'station' },
};

function dayLabel(createdAt: number, now: number): string {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (createdAt >= start.getTime()) return 'Today';
  if (createdAt >= start.getTime() - 86_400_000) return 'Yesterday';
  return 'Earlier';
}

/** <summary>The Inbox panel: every alert and message the corporation has received, grouped by day, with the place each one points to.</summary> */
export function InboxPanel() {
  const entries = useGameStore(s => s.state.notifications.entries);
  const seed = useGameStore(s => s.state.galaxy.seed);
  const now = useGameStore(s => s.state.lastUpdatedAt);
  const markRead = useGameStore(s => s.markNotificationRead);
  const markAllRead = useGameStore(s => s.markAllNotificationsRead);
  const archive = useGameStore(s => s.archiveNotification);
  const restore = useGameStore(s => s.restoreNotification);
  const archiveRead = useGameStore(s => s.archiveReadNotifications);
  const navigate = useUiStore(s => s.navigate);
  const panel = useUiStore(s => s.panelStates.inbox);
  const setPanelState = useUiStore(s => s.setPanelState);
  const view: InboxView = panel.activeView ?? 'all';
  const showArchived = panel.showArchived ?? false;
  const openId = panel.selectedNotificationId ?? null;

  const unread = useMemo(() => getUnreadNotificationCount(entries), [entries]);
  const counts = useMemo(() => ({
    all: filterNotifications(entries, 'all', showArchived).length,
    unread: filterNotifications(entries, 'unread', showArchived).length,
    alerts: filterNotifications(entries, 'alerts', showArchived).length,
    messages: filterNotifications(entries, 'messages', showArchived).length,
  }), [entries, showArchived]);
  const visible = useMemo(
    () => [...filterNotifications(entries, view, showArchived)].sort((a, b) => b.createdAt - a.createdAt),
    [entries, view, showArchived],
  );
  const groups = useMemo(() => {
    const result: Array<{ label: string; items: NotificationEntry[][] }> = [];
    for (const entry of visible) {
      const label = dayLabel(entry.createdAt, now);
      let group = result.find(item => item.label === label);
      if (!group) {
        group = { label, items: [] };
        result.push(group);
      }
      const last = group.items[group.items.length - 1];
      if (last && last[0].title === entry.title && last[0].body === entry.body && !!last[0].archivedAt === !!entry.archivedAt) last.push(entry);
      else group.items.push([entry]);
    }
    return result;
  }, [visible, now]);
  const hasRead = entries.some(entry => entry.readAt && !entry.archivedAt);

  const toggle = (run: NotificationEntry[]) => {
    const next = openId === run[0].id ? null : run[0].id;
    setPanelState('inbox', { selectedNotificationId: next });
    if (next) run.filter(item => !item.readAt).forEach(item => markRead(item.id));
  };

  const open = (entry: NotificationEntry) => {
    if (!entry.focusTarget) return;
    navigate(entry.focusTarget.panelId, {
      entityType: entry.focusTarget.entityType,
      entityId: entry.focusTarget.entityId,
      panelSection: entry.focusTarget.panelSection,
      parentEntityId: entry.focusTarget.parentEntityId,
    });
  };

  const summary = [
    unread > 0 ? `${unread} unread` : 'All caught up',
    `${entries.filter(entry => !entry.archivedAt).length} kept`,
  ].join(' · ');

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DockedHeader
        title="Inbox"
        summary={summary}
        actions={unread > 0 ? <ActionButton size="sm" tone="ghost" onClick={markAllRead}>Mark all read</ActionButton> : undefined}
      />
      <div className="flex shrink-0 flex-wrap items-center gap-3 px-5 pb-3">
        <Segmented
          mode="tabs"
          label="Inbox views"
          options={[
            { value: 'all', label: `All ${counts.all}` },
            { value: 'unread', label: `Unread ${counts.unread}` },
            { value: 'alerts', label: `Alerts ${counts.alerts}` },
            { value: 'messages', label: `Messages ${counts.messages}` },
          ]}
          value={view}
          onChange={value => setPanelState('inbox', { activeView: value })}
        />
        <label className="ml-auto flex items-center gap-2 font-ui text-ui-xs text-ink-muted">
          Archived
          <Switch label="Show archived" checked={showArchived} onChange={value => setPanelState('inbox', { showArchived: value })} />
        </label>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-6 pt-1">
        {groups.length === 0 ? (
          <QuietNote>{view === 'unread' ? 'Nothing unread.' : 'Nothing here yet. Fleet arrivals, finished jobs and discoveries will show up here.'}</QuietNote>
        ) : (
          <div className="flex flex-col gap-4">
            {groups.map(group => (
              <section key={group.label} className="flex flex-col gap-1.5">
                <h4 className="font-ui text-ui-sm font-semibold text-ink-strong">{group.label}</h4>
                {group.items.map(run => {
                  const entry = run[0];
                  const expanded = openId === entry.id;
                  const source = notificationPlace(entry, seed);
                  const unreadInRun = run.some(item => !item.readAt);
                  return (
                    <RosterRow key={entry.id} expanded={expanded}>
                      <RosterRowButton expanded={expanded} onToggle={() => toggle(run)}>
                        <span className={cx('h-2 w-2 shrink-0 rounded-full', SEVERITY_DOT[entry.severity], !unreadInRun && 'opacity-40')} aria-hidden="true" />
                        <ArtPicture art={CATEGORY_ART[entry.category]} width={48} height={36} className={unreadInRun ? undefined : 'opacity-50'} />
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className={cx('truncate text-ui-sm', unreadInRun ? 'font-semibold text-ink-strong' : 'text-ink-muted')}>
                            {entry.title}
                            {run.length > 1 && <span className="ml-1.5 font-num text-ui-2xs font-normal text-ink-subtle">×{run.length}</span>}
                            {unreadInRun && <span className="sr-only"> (unread)</span>}
                          </span>
                          {!expanded && <span className="truncate text-ui-xs text-ink-subtle">{entry.body}</span>}
                        </span>
                        <span className="shrink-0 font-num text-ui-2xs text-ink-subtle">{formatNotificationAge(entry.createdAt, now)}</span>
                      </RosterRowButton>
                      {expanded && (
                        <div className="flex flex-col gap-3 border-t border-surface-600/50 px-3.5 pb-3.5 pt-3">
                          <p className="font-ui text-ui-sm text-ink">{entry.body}</p>
                          <p className="font-ui text-ui-2xs text-ink-subtle">
                            {CATEGORY_LABELS[entry.category]}{source ? ` · ${source}` : ''}{run.length > 1 ? ` · ${run.length} times, first ${formatNotificationAge(run[run.length - 1].createdAt, now)}` : ''}{entry.archivedAt ? ' · archived' : ''}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {entry.focusTarget && (
                              <ActionButton size="sm" tone="primary" onClick={() => open(entry)}>{entry.actionLabel ?? 'Open'}</ActionButton>
                            )}
                            {entry.archivedAt ? (
                              <ActionButton size="sm" tone="ghost" onClick={() => run.forEach(item => restore(item.id))}>Restore</ActionButton>
                            ) : (
                              <ActionButton size="sm" tone="ghost" onClick={() => run.forEach(item => archive(item.id))}>{run.length > 1 ? `Archive all ${run.length}` : 'Archive'}</ActionButton>
                            )}
                          </div>
                        </div>
                      )}
                    </RosterRow>
                  );
                })}
              </section>
            ))}
            {hasRead && !showArchived && (
              <ActionButton size="sm" tone="ghost" className="self-start" onClick={archiveRead}>Archive everything read</ActionButton>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
