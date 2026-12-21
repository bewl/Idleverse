import { useEffect, useRef, useState } from 'react';
import type { NotificationEntry, NotificationSeverity } from '@/types/game.types';
import { getSystemById } from '@/game/galaxy/galaxy.gen';
import { CloseIcon, IconButton, cx } from '@/ui/primitives';
import { formatNotificationAge } from '@/ui/components/notificationFormat';

const TOAST_EXIT_MS = 260;

const SEVERITY_DOT: Record<NotificationSeverity, string> = {
  critical: 'bg-red-400',
  warning: 'bg-amber-400',
  success: 'bg-emerald-400',
  queued: 'bg-violet-400',
  info: 'bg-cyan-400',
};

const SEVERITY_BORDER: Record<NotificationSeverity, string> = {
  critical: 'border-red-400/40',
  warning: 'border-amber-400/35',
  success: 'border-slate-400/20',
  queued: 'border-slate-400/20',
  info: 'border-slate-400/20',
};

function resolveSourceLabel(entry: NotificationEntry, galaxySeed: number): string {
  try {
    return getSystemById(galaxySeed, entry.sourceSystem).name;
  } catch {
    return entry.sourceSystem;
  }
}

interface NotificationToastStackProps {
  entries: NotificationEntry[];
  galaxySeed: number;
  onOpen(entry: NotificationEntry): void;
  onDismiss(notificationId: string): void;
}

interface RenderedToastEntry {
  entry: NotificationEntry;
  exiting: boolean;
}

/** <summary>New messages that pop up briefly in the corner; click one to go to its source.</summary> */
export function NotificationToastStack({ entries, galaxySeed, onOpen, onDismiss }: NotificationToastStackProps) {
  const [renderedEntries, setRenderedEntries] = useState<RenderedToastEntry[]>(() => entries.map(entry => ({ entry, exiting: false })));
  const exitTimersRef = useRef<Record<string, number>>({});

  useEffect(() => {
    setRenderedEntries(current => {
      const nextIds = new Set(entries.map(entry => entry.id));
      const nextMap = new Map(entries.map(entry => [entry.id, entry]));
      const nextRendered: RenderedToastEntry[] = [];

      for (const renderedEntry of current) {
        const updatedEntry = nextMap.get(renderedEntry.entry.id);
        if (updatedEntry) {
          nextRendered.push({ entry: updatedEntry, exiting: false });
          nextMap.delete(renderedEntry.entry.id);
          const exitTimer = exitTimersRef.current[renderedEntry.entry.id];
          if (exitTimer) {
            window.clearTimeout(exitTimer);
            delete exitTimersRef.current[renderedEntry.entry.id];
          }
          continue;
        }

        if (!renderedEntry.exiting) {
          nextRendered.push({ ...renderedEntry, exiting: true });
          exitTimersRef.current[renderedEntry.entry.id] = window.setTimeout(() => {
            setRenderedEntries(active => active.filter(candidate => candidate.entry.id !== renderedEntry.entry.id));
            delete exitTimersRef.current[renderedEntry.entry.id];
          }, TOAST_EXIT_MS);
          continue;
        }

        nextRendered.push(renderedEntry);
      }

      for (const entry of entries) {
        if (!current.some(candidate => candidate.entry.id === entry.id) && nextIds.has(entry.id)) {
          nextRendered.push({ entry, exiting: false });
        }
      }

      return nextRendered;
    });
  }, [entries]);

  useEffect(() => () => {
    Object.values(exitTimersRef.current).forEach(timerId => window.clearTimeout(timerId));
  }, []);

  if (renderedEntries.length === 0) return null;

  return (
    <div className="pointer-events-none flex w-[min(22rem,calc(100vw-1.5rem))] flex-col gap-2">
      {renderedEntries.map(({ entry, exiting }) => (
        <div
          key={entry.id}
          className={cx(
            'pointer-events-auto flex items-start gap-2.5 rounded-xl border bg-[rgba(8,12,24,0.94)] py-2.5 pl-3 pr-1.5 shadow-[0_18px_50px_rgba(0,0,0,0.5)] backdrop-blur-xl transition-all duration-300 ease-out',
            SEVERITY_BORDER[entry.severity],
            exiting ? 'translate-y-1 opacity-0' : 'translate-y-0 opacity-100',
          )}
        >
          <span aria-hidden="true" className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', SEVERITY_DOT[entry.severity])} />
          <button type="button" className="flex min-w-0 flex-1 flex-col gap-0.5 text-left" onClick={() => onOpen(entry)}>
            <span className="truncate font-ui text-ui-sm font-semibold text-ink-strong">{entry.title}</span>
            <span className="font-ui text-ui-xs text-ink">{entry.body}</span>
            <span className="font-ui text-ui-2xs text-ink-subtle">{resolveSourceLabel(entry, galaxySeed)} · {formatNotificationAge(entry.createdAt)}</span>
          </button>
          <IconButton label="Dismiss" onClick={() => onDismiss(entry.id)}>
            <CloseIcon />
          </IconButton>
        </div>
      ))}
    </div>
  );
}
