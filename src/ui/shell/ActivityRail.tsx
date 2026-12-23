import { useUiStore } from '@/stores/uiStore';
import type { RunningTimer, RunningTimerKind } from '@/game/selectors/runningTimers';
import { useActivitySnapshot } from '@/ui/shell/useActivitySnapshot';
import { formatResourceAmount } from '@/game/resources/resourceRegistry';
import { ArtPicture, ListRow, Meter, SectionLabel, StatusDot, Timer, cx, type Status } from '@/ui/primitives';
import { attentionArt, fleetArt, timerArt } from '@/ui/shell/activityArt';

const KIND_STATUS: Record<RunningTimerKind, Status> = {
  manufacturing: 'active',
  reprocessing: 'active',
  research: 'queued',
  copy: 'queued',
  warp: 'active',
  transit: 'active',
  haul: 'pending',
  courier: 'pending',
  scan: 'active',
  'belt-respawn': 'idle',
};

const KIND_LABEL: Record<RunningTimerKind, string> = {
  manufacturing: 'Building',
  reprocessing: 'Refining',
  research: 'Research',
  copy: 'Copying',
  warp: 'Warp',
  transit: 'Transit',
  haul: 'Hauling',
  courier: 'Courier',
  scan: 'Scanning',
  'belt-respawn': 'Belt',
};

function TimerRow({ timer, now, onOpen }: { timer: RunningTimer; now: number; onOpen: (timer: RunningTimer) => void }) {
  const status = KIND_STATUS[timer.kind];
  const hasTime = timer.remainingSeconds !== null && timer.totalSeconds !== null;
  return (
    <ListRow
      title={timer.label}
      subtitle={[KIND_LABEL[timer.kind], timer.detail].filter(Boolean).join(' · ')}
      leading={<ArtPicture art={timerArt(timer)} width={40} height={32} />}
      onSelect={() => onOpen(timer)}
      detail={hasTime ? (
        <Timer
          endsAt={now + (timer.remainingSeconds ?? 0) * 1000}
          durationSeconds={timer.totalSeconds ?? 0}
          label={timer.label}
          status={status === 'idle' ? 'queued' : status}
        />
      ) : (
        <span className="font-ui text-ui-xs text-ink-subtle">In progress</span>
      )}
    />
  );
}

export function ActivityContent({ onNavigate }: { onNavigate?: () => void }) {
  const { now, timers, attention, storage } = useActivitySnapshot();
  const navigate = useUiStore(s => s.navigate);
  const inspect = useUiStore(s => s.inspect);

  const openTimer = (timer: RunningTimer) => {
    if (timer.kind === 'transit' && timer.id.startsWith('transit:fleet:')) {
      navigate('starmap');
      inspect({ kind: 'fleet', id: timer.id.slice('transit:fleet:'.length), systemId: timer.systemId });
    } else if (timer.kind === 'scan' && timer.systemId) {
      navigate('system', { entityType: 'system', entityId: timer.systemId });
    } else if (timer.kind === 'warp' && timer.systemId) {
      navigate('starmap');
      inspect({ kind: 'system', id: timer.systemId, systemId: timer.systemId });
    } else {
      navigate(timer.panelId);
    }
    onNavigate?.();
  };

  return (
    <div className="pb-3">
      {attention.length > 0 && (
        <>
          <SectionLabel trailing={attention.length}>Needs attention</SectionLabel>
          {attention.map(item => (
            <ListRow
              key={item.id}
              title={item.label}
              subtitle={item.detail}
              status={item.severity}
              leading={<ArtPicture art={attentionArt(item)} width={40} height={32} />}
              onSelect={() => { navigate(item.panelId); onNavigate?.(); }}
            />
          ))}
        </>
      )}

      <SectionLabel trailing={timers.length}>Running</SectionLabel>
      {timers.length === 0 ? (
        <p className="px-4 font-ui text-ui-sm text-ink-subtle">Nothing is running right now.</p>
      ) : (
        timers.map(timer => <TimerRow key={timer.id} timer={timer} now={now} onOpen={openTimer} />)
      )}

      {storage.length > 0 && (
        <>
          <SectionLabel>Fleet holds</SectionLabel>
          {storage.map(entry => (
            <ListRow
              key={entry.fleetId}
              title={entry.fleetName}
              leading={<ArtPicture art={fleetArt(entry.fleetId)} width={40} height={32} />}
              value={`${Math.round(entry.fraction * 100)}%`}
              subtitle={`${formatResourceAmount(entry.used, 0)} / ${formatResourceAmount(entry.capacity, 0)} m³`}
              onSelect={() => { navigate('starmap'); inspect({ kind: 'fleet', id: entry.fleetId, systemId: null }); onNavigate?.(); }}
              detail={<Meter value={entry.fraction} label={`${entry.fleetName} hold`} status={entry.fraction >= 0.9 ? 'pending' : 'active'} />}
            />
          ))}
        </>
      )}
    </div>
  );
}

export function ActivityRail({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const { timers, attention } = useActivitySnapshot();
  const alert = attention.some(item => item.severity === 'danger') ? 'danger' : attention.length > 0 ? 'pending' : null;

  if (collapsed) {
    return (
      <aside aria-label="Activity" className="shell-activity-rail shell-activity-rail--collapsed">
        <button type="button" className="shell-rail-btn" onClick={onToggle} aria-label={`Show activity, ${timers.length} running`} aria-expanded={false}>
          <span className="font-num text-ui-lg font-semibold text-ink-strong">{timers.length}</span>
          <span className="text-ui-2xs">Running</span>
          {alert && <StatusDot status={alert} label={`${attention.length} need attention`} />}
        </button>
      </aside>
    );
  }

  return (
    <aside aria-label="Activity" className="shell-activity-rail">
      <header className="flex shrink-0 items-center gap-2 border-b border-surface-600/60 px-4 py-2.5">
        <h2 className="font-ui text-ui-base font-semibold text-ink-strong">Activity</h2>
        <span className={cx('font-num text-ui-xs', timers.length > 0 ? 'text-cyan-300' : 'text-ink-subtle')}>{timers.length}</span>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded
          className="ml-auto rounded-md px-2 py-1 font-ui text-ui-xs text-ink-subtle hover:bg-surface-700 hover:text-ink-strong"
        >
          Hide
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <ActivityContent />
      </div>
    </aside>
  );
}
