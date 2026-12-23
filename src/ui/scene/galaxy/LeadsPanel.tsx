import { LICENCE_PICTURES } from '@/ui/features/licences/licencePictures';
import { HULL_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { useEffect, useState } from 'react';
import type { Lead, LeadFact, LeadKind } from '@/game/selectors/leads';
import { FOCUS_DEFINITIONS, type FocusId } from '@/game/focus/focus.config';
import type { LeadOutcome } from '@/ui/scene/galaxy/useLeads';
import { ActionButton, StatusDot, cx, isFolded, toggleFold, type FoldState, ArtPicture, type ArtRef } from '@/ui/primitives';
import { FactLabel, OrderFacts } from '@/ui/scene/galaxy/orderPreview';
import { PAYOFF_LABEL, payoffFact, payoffText } from '@/ui/scene/galaxy/orderFormat';
import { MARKET_EVENT_HEX } from '@/ui/scene/galaxy/marketEventView';
import type { MarketEventKind } from '@/game/systems/market/marketEvents';

/** <summary>One known market event as Next moves lists it.</summary> */
export interface MarketEventRow {
  id: string;
  kind: MarketEventKind;
  title: string;
  /** <summary>Where it is and how far away, such as "Vale · 24 LY".</summary> */
  place: string;
  /** <summary>Where it stands, such as "At peak · eases in 6h 10m".</summary> */
  phase: string;
}

/** <summary>The row of Next moves the pointer or keyboard focus is on.</summary> */
export interface MoveHover {
  type: 'lead' | 'event' | 'forecast';
  id: string;
}

/** <summary>How long the note saying what a confirmed lead did stays in the list, in milliseconds.</summary> */
export const FEEDBACK_MS = 6_000;

/** <summary>The most market events Next moves lists.</summary> */
export const MARKET_EVENT_ROW_LIMIT = 4;

/** <summary>One forecast market event as Next moves lists it.</summary> */
export interface MarketForecastRow {
  id: string;
  kind: MarketEventKind;
  title: string;
  /** <summary>Where it will be, such as "Vale · 24 LY" or "somewhere in Lantern Reach".</summary> */
  place: string;
  /** <summary>When it begins, such as "starts in 3h 10m".</summary> */
  when: string;
  /** <summary>The centre system when the forecast names it; null when only the region is known.</summary> */
  systemId: string | null;
}

/** <summary>The most forecasts Next moves lists.</summary> */
export const MARKET_FORECAST_ROW_LIMIT = 3;

const KIND_LABEL: Record<LeadKind, string> = {
  mine: 'Mining',
  move: 'Move',
  haul: 'Haul',
  trade: 'Trade',
  licence: 'Licence',
  ship: 'Ships',
  produce: 'Industry',
  sell: 'Sell',
  explore: 'Explore',
  patrol: 'Combat',
  contract: 'Contract',
  hunt: 'Combat',
  survey: 'Survey',
  credit: 'Credit',
  charter: 'Charter',
};

const KIND_ART: Record<LeadKind, ArtRef> = {
  mine: { hull: 'mining-frigate' },
  move: { hull: 'frigate' },
  haul: { hull: 'hauler' },
  trade: { place: 'routes' },
  licence: { place: 'station' },
  ship: { hull: 'frigate' },
  produce: { place: 'factory' },
  sell: { place: 'station' },
  explore: { place: 'explore' },
  patrol: { place: 'combat' },
  contract: { place: 'intel' },
  hunt: { place: 'combat' },
  survey: { place: 'explore' },
  credit: { place: 'station' },
  charter: { place: 'station' },
};

function leadArt({ kind, order }: Lead): ArtRef {
  if (order.type === 'sell' || order.type === 'buy' || order.type === 'autoSell') return { good: order.resourceId };
  if (order.type === 'licence') return LICENCE_PICTURES[order.id];
  if (order.type === 'refine') return { place: 'refinery' };
  if (order.type === 'research' || order.type === 'copyBlueprint') return { place: 'lab' };
  const hull = order.type === 'deploy' ? HULL_DEFINITIONS[order.hullId] : undefined;
  return hull ? { hull: hull.shipClass } : KIND_ART[kind];
}

/** <summary>The fleet a lead would send and how far it flies, such as "Third Wing · 2 jumps".</summary> */
function leadFleetLine(lead: Lead): string {
  const hops = Math.max(0, lead.path.length - 1);
  return `${lead.fleetName} · ${hops === 0 ? 'already there' : `${hops} ${hops === 1 ? 'jump' : 'jumps'}`}`;
}

function LeadFacts({ facts, payoff }: { facts: LeadFact[]; payoff: Lead['payoff'] }) {
  const pay = payoffFact(payoff);
  return (
    <dl className="flex flex-col gap-1.5 rounded-xl border border-surface-600/60 bg-surface-950/40 px-3 py-2.5">
      {facts.map(fact => (
        <div key={fact.label} className="flex items-baseline justify-between gap-3">
          <dt className="shrink-0 font-ui text-ui-xs text-ink-subtle"><FactLabel label={fact.label} about={fact.about} /></dt>
          <dd className="min-w-0 text-right font-ui text-ui-sm text-ink">{fact.value}</dd>
        </div>
      ))}
      {pay && payoff && (
        <div className="flex items-baseline justify-between gap-3">
          <dt className="shrink-0 font-ui text-ui-xs text-ink-subtle">{PAYOFF_LABEL[payoff.unit]}</dt>
          <dd className="font-num text-ui-sm text-emerald-300">{pay}</dd>
        </div>
      )}
    </dl>
  );
}

function LeadCard({ lead, onConfirm, onDismiss, onBack }: {
  lead: Lead;
  onConfirm: () => void;
  onDismiss: () => void;
  onBack: () => void;
}) {
  const hops = lead.path.length - 1;
  return (
    <div className="flex flex-col gap-3 px-4 pb-4 pt-1">
      <div className="flex items-start gap-2.5">
        <ArtPicture art={leadArt(lead)} width={64} height={48} />
        <div className="min-w-0">
          <p className="font-ui text-ui-xs text-ink-subtle">{KIND_LABEL[lead.kind]}{lead.otherFocus && ` · ${FOCUS_DEFINITIONS[lead.otherFocus].name} work`}</p>
          <h3 className="font-ui text-ui-base font-semibold text-ink-strong">{lead.title}</h3>
        </div>
      </div>
      {lead.reason && <p className="font-ui text-ui-sm leading-relaxed text-ink-muted">{lead.reason}</p>}
      {lead.facts ? <LeadFacts facts={lead.facts} payoff={lead.payoff} /> : <OrderFacts fleetName={lead.fleetName} hops={hops} travelSeconds={lead.travelSeconds} legSecurity={lead.legSecurity} more={lead.moreFacts} payoff={lead.payoff} upfront={lead.upfront} />}
      <div className="flex items-center gap-2">
        <ActionButton tone="solid" onClick={onConfirm} className="flex-1">Confirm</ActionButton>
        <ActionButton tone="ghost" onClick={onDismiss}>Not now</ActionButton>
      </div>
      <button type="button" onClick={onBack} className="self-start font-ui text-ui-xs text-ink-subtle hover:text-ink">← All next moves</button>
    </div>
  );
}

/**
 * <summary>The map's short list of suggested next moves. Picking one opens a preview card with the fleet, route, travel time and payoff, and Confirm gives the order. Known market events are listed below the leads, then events Market Intelligence sees coming.</summary>
 * <param name="selectedId">The lead being previewed, or null to show the list.</param>
 * <param name="onSelect">Called with a lead to preview it, or null to go back to the list.</param>
 * <param name="onHover">Called with the row under the pointer or keyboard focus, or null when it leaves, so the map can point out its systems.</param>
 * <param name="onConfirm">Gives the lead's order and reports what happened.</param>
 * <param name="onDismiss">Sets a lead aside for this session.</param>
 * <param name="events">Known market events, nearest first; the first few are listed under the leads.</param>
 * <param name="activeEventId">The event shown on the map now, if any.</param>
 * <param name="onEventSelect">Called with an event's id to show it on the map with its prices.</param>
 * <param name="forecasts">Market events Market Intelligence sees coming, soonest first.</param>
 * <param name="onForecastSelect">Called with a forecast's centre system to show it on the map.</param>
 * <param name="focuses">The paths the corporation follows, named in the title. With several, the list can show just one.</param>
 * <param name="only">The one path the list is limited to, or null for all.</param>
 * <param name="onOnly">Called with a path to limit the list to, or null to show all again.</param>
 * <param name="tight">Folds the list to its title bar while the map is short of space, unless the player opens it.</param>
 */
export function LeadsPanel({ leads, selectedId, onSelect, onHover, onConfirm, onDismiss, events = [], activeEventId = null, onEventSelect, forecasts = [], onForecastSelect, focuses = [], only = null, onOnly, tight = false, className }: {
  leads: Lead[];
  selectedId: string | null;
  onSelect: (lead: Lead | null) => void;
  onHover?: (row: MoveHover | null) => void;
  onConfirm: (lead: Lead) => LeadOutcome;
  onDismiss: (id: string) => void;
  events?: MarketEventRow[];
  activeEventId?: string | null;
  onEventSelect?: (id: string) => void;
  forecasts?: MarketForecastRow[];
  onForecastSelect?: (systemId: string) => void;
  focuses?: readonly FocusId[];
  only?: FocusId | null;
  onOnly?: (focus: FocusId | null) => void;
  tight?: boolean;
  className?: string;
}) {
  const [fold, setFold] = useState<FoldState>({ closed: false, keepOpen: false });
  const open = !isFolded(fold, tight);
  const [feedback, setFeedback] = useState<LeadOutcome | null>(null);
  const selected = leads.find(lead => lead.id === selectedId) ?? null;
  const urgent = leads.filter(lead => lead.urgent).length;

  useEffect(() => {
    if (!feedback) return undefined;
    const timer = window.setTimeout(() => setFeedback(null), FEEDBACK_MS);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const confirm = (lead: Lead) => {
    setFeedback(onConfirm(lead));
    onSelect(null);
  };

  return (
    <section aria-label="Next moves" className={cx('flex flex-col', className)}>
      <button
        type="button"
        onClick={() => { setFold(state => toggleFold(state, tight)); setFeedback(null); }}
        aria-expanded={open}
        className="flex items-center gap-2 px-4 py-2.5 text-left"
      >
        <span className="flex-1 font-ui text-ui-sm font-semibold text-ink-strong">Next moves{focuses.length === 1 && <span className="text-cyan-300"> · {FOCUS_DEFINITIONS[focuses[0]].name}</span>}</span>
        {urgent > 0 && <StatusDot status="pending" label={`${urgent} need you soon`} />}
        <span className="font-num text-ui-xs text-ink-muted">{leads.length + Math.min(events.length, MARKET_EVENT_ROW_LIMIT)}</span>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={cx('text-ink-subtle transition-transform', open ? 'rotate-180' : '')} aria-hidden>
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {open && selected && (
        <LeadCard
          lead={selected}
          onConfirm={() => confirm(selected)}
          onDismiss={() => { onDismiss(selected.id); onSelect(null); }}
          onBack={() => onSelect(null)}
        />
      )}
      {open && !selected && (
        <div className="flex flex-col pb-2">
          {feedback && (
            <p role="status" className={cx('mx-4 mb-2 rounded-lg px-3 py-2 font-ui text-ui-xs', feedback.ok ? 'bg-emerald-400/10 text-emerald-200' : 'bg-amber-400/10 text-amber-200')}>
              {feedback.text}
            </p>
          )}
          {focuses.length > 1 && onOnly && (
            <div className="flex flex-wrap gap-1 px-4 pb-2" role="group" aria-label="Show moves for">
              {[null, ...focuses].map(focus => (
                <button key={focus ?? 'all'} type="button" aria-pressed={only === focus} onClick={() => onOnly(focus)} className={cx('rounded-full border px-2 py-0.5 font-ui text-ui-2xs', only === focus ? 'border-cyan-400/45 bg-cyan-400/10 text-cyan-100' : 'border-surface-600 text-ink-muted hover:border-slate-500 hover:text-ink')}>
                  {focus ? FOCUS_DEFINITIONS[focus].name : 'All'}
                </button>
              ))}
            </div>
          )}
          {leads.length === 0 && events.length === 0 && forecasts.length === 0 && <p className="px-4 pb-2 font-ui text-ui-sm text-ink-subtle">Nothing needs you right now.</p>}
          {leads.map(lead => {
            const payoff = payoffText(lead.payoff);
            return (
              <button
                key={lead.id}
                type="button"
                onMouseEnter={() => onHover?.({ type: 'lead', id: lead.id })}
                onMouseLeave={() => onHover?.(null)}
                onFocus={() => onHover?.({ type: 'lead', id: lead.id })}
                onBlur={() => onHover?.(null)}
                onClick={() => { setFeedback(null); onSelect(lead); }}
                className="group flex items-center gap-2.5 px-4 py-2 text-left hover:bg-surface-700/50"
              >
                <ArtPicture art={leadArt(lead)} width={40} height={30} />
                {lead.urgent && <span aria-label="Urgent" className="h-2 w-2 shrink-0 rounded-full bg-amber-300" />}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-ui text-ui-sm text-ink group-hover:text-ink-strong">{lead.title}</span>
                  {!lead.facts && lead.fleetName && <span className="truncate font-ui text-ui-2xs text-ink-subtle">{leadFleetLine(lead)}</span>}
                </span>
                {lead.otherFocus && <span className="shrink-0 rounded-full border border-violet-400/40 px-1.5 font-ui text-ui-2xs text-violet-200">{FOCUS_DEFINITIONS[lead.otherFocus].name}</span>}
                {payoff && <span className="shrink-0 font-num text-ui-xs text-emerald-300/90">{payoff}</span>}
                {!payoff && lead.hint && <span className="shrink-0 font-num text-ui-xs text-ink-subtle">{lead.hint}</span>}
              </button>
            );
          })}
          {(events.length > 0 || forecasts.length > 0) && (
            <div className="mt-1 flex flex-col border-t border-surface-600/50 pt-1.5">
              {events.length > 0 && <p className="px-4 pb-1 font-ui text-ui-xs font-semibold text-ink-muted">
                Market events
                {events.length > MARKET_EVENT_ROW_LIMIT && <span className="ml-1.5 font-num text-ink-muted">{events.length} known</span>}
              </p>}
              {events.slice(0, MARKET_EVENT_ROW_LIMIT).map(event => (
                <button
                  key={event.id}
                  type="button"
                  onMouseEnter={() => onHover?.({ type: 'event', id: event.id })}
                  onMouseLeave={() => onHover?.(null)}
                  onFocus={() => onHover?.({ type: 'event', id: event.id })}
                  onBlur={() => onHover?.(null)}
                  onClick={() => { setFeedback(null); onHover?.(null); onEventSelect?.(event.id); }}
                  aria-pressed={event.id === activeEventId}
                  className={cx('group flex items-start gap-2.5 px-4 py-1.5 text-left hover:bg-surface-700/50', event.id === activeEventId && 'bg-surface-700/40')}
                >
                  <span aria-hidden className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: MARKET_EVENT_HEX[event.kind] }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-ui text-ui-sm text-ink group-hover:text-ink-strong">{event.title}</span>
                    <span className="block truncate font-ui text-ui-2xs text-ink-subtle">{event.place} · {event.phase}</span>
                  </span>
                </button>
              ))}
              {forecasts.length > 0 && (
                <p className="px-4 pb-1 pt-1.5 font-ui text-ui-xs font-semibold text-ink-muted">
                  Coming up
                  {forecasts.length > MARKET_FORECAST_ROW_LIMIT && <span className="ml-1.5 font-num text-ink-muted">{forecasts.length} foreseen</span>}
                </p>
              )}
              {forecasts.slice(0, MARKET_FORECAST_ROW_LIMIT).map(forecast => (
                <button
                  key={forecast.id}
                  type="button"
                  disabled={!forecast.systemId}
                  onMouseEnter={() => onHover?.({ type: 'forecast', id: forecast.id })}
                  onMouseLeave={() => onHover?.(null)}
                  onFocus={() => onHover?.({ type: 'forecast', id: forecast.id })}
                  onBlur={() => onHover?.(null)}
                  onClick={() => { if (forecast.systemId) { setFeedback(null); onHover?.(null); onForecastSelect?.(forecast.systemId); } }}
                  className="group flex items-start gap-2.5 px-4 py-1.5 text-left enabled:hover:bg-surface-700/50 disabled:cursor-default"
                >
                  <span aria-hidden className="mt-1.5 h-2 w-2 shrink-0 rounded-full border border-dashed" style={{ borderColor: MARKET_EVENT_HEX[forecast.kind] }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-ui text-ui-sm text-ink-muted group-enabled:group-hover:text-ink-strong">{forecast.title}</span>
                    <span className="block truncate font-ui text-ui-2xs text-ink-subtle">{forecast.place} · {forecast.when}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
