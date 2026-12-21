import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { formatCredits } from '@/game/resources/resourceRegistry';
import { isTutorialStepCurrent } from '@/game/progression/tutorialSequence';
import { buildHqCards, computeNetWorth, netWorthPerSecond, suggestNextSkill, type HqCard } from '@/game/selectors/hq';
import { useResourceRates } from '@/game/hooks/useResourceRates';
import { skillLevelTotals } from '@/game/selectors/skills';
import { formatNotificationAge } from '@/ui/components/notificationFormat';
import { DetailSection, MiniStat, QuietNote } from '@/ui/features/fleets/rosterParts';
import { netWorthTrend, useNetWorthHistory } from '@/ui/hooks/useNetWorthHistory';
import { ActionButton, Sparkline, cx, formatRate } from '@/ui/primitives';

const CARD_ICONS: Record<HqCard['id'], string> = {
  command: 'M3 12 9 7h9l3 5-3 5H9z M9 7v10',
  produce: 'M3 20V10l5 3V10l5 3V6l8 4v10z',
  earn: 'M4 17 9 11l4 3 7-8 M15 6h5v5',
  grow: 'M12 20V8 M7 13l5-5 5 5 M5 4h14',
};

function NetWorthHero() {
  const state = useGameStore(s => s.state);
  const samples = useNetWorthHistory(s => s.samples);
  const rates = useResourceRates();
  const now = state.lastUpdatedAt;
  const worth = computeNetWorth(state);
  const credits = state.resources.credits ?? 0;
  const trend = netWorthTrend(samples, worth, now);
  const perSecond = netWorthPerSecond(state, rates);
  const values = [...samples.map(sample => sample.value), worth];
  const trendText = [
    Math.abs(perSecond) >= 0.005 ? formatRate(perSecond, 'ISK') : null,
    trend.lastHour !== null ? `${trend.lastHour >= 0 ? 'up' : 'down'} ${formatCredits(Math.abs(trend.lastHour))} in the last hour` : null,
  ].filter(Boolean).join(' · ');

  return (
    <section className="flex flex-wrap items-end gap-x-6 gap-y-3 rounded-2xl border border-cyan-400/25 bg-surface-900/70 px-5 py-4">
      <div className="flex min-w-[220px] flex-1 flex-col gap-1">
        <span className="font-ui text-ui-2xs font-semibold uppercase tracking-wider text-ink-subtle">Net worth · {state.corp?.name ?? 'Your corp'}</span>
        <span className="whitespace-nowrap font-num text-[34px] font-semibold leading-tight text-ink-strong">{formatCredits(worth)}</span>
        <span className={cx('font-ui text-ui-xs', perSecond < 0 ? 'text-amber-300' : 'text-emerald-300')}>
          {trendText || 'The trend fills in as the session runs.'}
        </span>
        <span className="font-ui text-ui-2xs text-ink-subtle">{formatCredits(credits)} in the bank, the rest is stock at HQ at today’s prices</span>
      </div>
      <Sparkline values={values} width={260} height={56} label="Net worth this session" className="shrink-0" />
    </section>
  );
}

function NextSteps() {
  const state = useGameStore(s => s.state);
  const queueSkillPlan = useGameStore(s => s.queueSkillPlan);
  const completeTutorialStep = useGameStore(s => s.completeTutorialStep);
  const navigate = useUiStore(s => s.navigate);
  const cards = buildHqCards(state);
  const highlight = isTutorialStepCurrent(state, 'command-deck') || isTutorialStepCurrent(state, 'guidance-handoff');

  const act = (card: HqCard) => {
    if (highlight) return completeTutorialStep();
    if (card.cta === 'Open skills') return navigate('skills');
    if (card.id === 'command') return navigate('fleet');
    if (card.id === 'produce') return navigate('manufacturing', { entityType: 'panel', entityId: 'industry', panelSection: 'lines' });
    if (card.id === 'earn') return navigate('market', { entityType: 'panel', entityId: 'market', panelSection: 'sell' });
    const next = suggestNextSkill(state);
    if (next && !state.systems.skills.activeSkillId) queueSkillPlan(next.skillId, next.level as 1 | 2 | 3 | 4 | 5);
    return navigate('skills');
  };

  return (
    <div
      data-tutorial-anchor={highlight ? 'overview-guidance-tab' : undefined}
      className={cx('grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-3', highlight && 'tutorial-breathe relative z-[74] rounded-2xl')}
    >
      {cards.map(card => (
        <article key={card.id} className={cx('flex flex-col gap-2.5 rounded-xl border px-4 py-3.5', card.needsYou ? 'border-amber-400/35 bg-amber-400/[0.05]' : 'border-surface-600/60 bg-surface-900/55')}>
          <div className="flex items-center gap-3">
            <span className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border', card.needsYou ? 'border-amber-400/40 bg-amber-400/10 text-amber-200' : 'border-cyan-400/30 bg-cyan-400/10 text-cyan-200')}>
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round"><path d={CARD_ICONS[card.id]} /></svg>
            </span>
            <h3 className="font-ui text-ui-base font-semibold text-ink-strong">{card.title}</h3>
            {card.needsYou && <span className="ml-auto rounded-full border border-amber-400/40 px-2 py-0.5 font-ui text-ui-2xs font-semibold text-amber-200">Needs you</span>}
          </div>
          <p className="min-h-[2.5em] font-ui text-ui-sm text-ink-muted">{card.line}</p>
          <ActionButton size="sm" tone={card.needsYou ? 'secondary' : 'primary'} className={cx('self-start', card.needsYou && 'border-amber-400/50 bg-amber-400/15 text-amber-50 hover:border-amber-300 hover:bg-amber-400/25')} onClick={() => act(card)}>
            {card.cta}
          </ActionButton>
        </article>
      ))}
    </div>
  );
}

function CorpStats() {
  const state = useGameStore(s => s.state);
  const fleet = state.systems.fleet;
  const totals = skillLevelTotals(state.systems.skills);
  const sold = Object.values(state.systems.market.lifetimeSold ?? {}).reduce((sum, value) => sum + value, 0);
  return (
    <DetailSection title="Your corp">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <MiniStat label="Fleets" value={Object.keys(fleet.fleets).length} />
        <MiniStat label="Ships" value={Object.keys(fleet.ships).length} />
        <MiniStat label="Pilots" value={Object.keys(fleet.pilots ?? {}).length} />
        <MiniStat label="Skill levels" value={`${totals.done}/${totals.total}`} />
        <MiniStat label="Blueprints" value={state.systems.manufacturing.blueprints.length} />
        <MiniStat label="Sold so far" value={formatCredits(sold)} />
      </div>
    </DetailSection>
  );
}

function RecentInbox() {
  const entries = useGameStore(s => s.state.notifications.entries);
  const now = useGameStore(s => s.state.lastUpdatedAt);
  const navigate = useUiStore(s => s.navigate);
  const setPanelState = useUiStore(s => s.setPanelState);
  const recent: Array<{ entry: (typeof entries)[number]; count: number }> = [];
  for (const entry of entries.filter(item => !item.archivedAt).sort((a, b) => b.createdAt - a.createdAt)) {
    const last = recent[recent.length - 1];
    if (last && last.entry.title === entry.title) last.count += 1;
    else if (recent.length < 5) recent.push({ entry, count: 1 });
    else break;
  }
  return (
    <DetailSection title="Recent" trailing={<button type="button" className="text-cyan-300 hover:underline" onClick={() => navigate('inbox')}>Open Inbox</button>}>
      {recent.length === 0 ? (
        <QuietNote>Nothing has happened yet.</QuietNote>
      ) : (
        <ul className="flex flex-col gap-1">
          {recent.map(({ entry, count }) => (
            <li key={entry.id}>
              <button
                type="button"
                onClick={() => { setPanelState('inbox', { selectedNotificationId: entry.id }); navigate('inbox'); }}
                className="flex min-h-[38px] w-full items-center gap-2.5 rounded-lg border border-surface-600/50 bg-surface-900/45 px-3 text-left font-ui hover:border-slate-500/60"
              >
                <span className={cx('h-2 w-2 shrink-0 rounded-full', entry.readAt ? 'bg-slate-500' : 'bg-cyan-400')} aria-hidden="true" />
                <span className={cx('min-w-0 flex-1 truncate text-ui-sm', entry.readAt ? 'text-ink-muted' : 'text-ink-strong')}>{entry.title}{count > 1 && <span className="ml-1.5 font-num text-ui-2xs text-ink-subtle">×{count}</span>}</span>
                <span className="shrink-0 font-num text-ui-2xs text-ink-subtle">{formatNotificationAge(entry.createdAt, now)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </DetailSection>
  );
}

/** <summary>HQ: net worth and its trend, the next move in each part of the game, the corp at a glance and recent news.</summary> */
export function HqView() {
  return (
    <div className="flex flex-col gap-5">
      <NetWorthHero />
      <NextSteps />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-5">
        <CorpStats />
        <RecentInbox />
      </div>
    </div>
  );
}
