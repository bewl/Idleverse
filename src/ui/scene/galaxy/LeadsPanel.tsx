import { useState } from 'react';
import type { Lead, LeadKind } from '@/game/selectors/leads';
import type { LeadOutcome } from '@/ui/scene/galaxy/useLeads';
import { ActionButton, StatusDot, cx } from '@/ui/primitives';
import { OrderFacts } from '@/ui/scene/galaxy/orderPreview';
import { payoffText } from '@/ui/scene/galaxy/orderFormat';

const KIND_LABEL: Record<LeadKind, string> = {
  mine: 'Mining',
  move: 'Move',
  haul: 'Haul',
  trade: 'Trade',
};

function LeadIcon({ kind, size = 16 }: { kind: LeadKind; size?: number }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  if (kind === 'mine') {
    return (
      <svg {...common}>
        <path d="M4 20l7-7" />
        <path d="M14 4c3 0 6 3 6 6" />
        <path d="M9 6c2-2 7-2 9 0l-9 9c-2-2-2-7 0-9z" />
      </svg>
    );
  }
  if (kind === 'move') {
    return (
      <svg {...common}>
        <circle cx="5" cy="18" r="2" />
        <path d="M7 16l10-10" />
        <path d="M11 6h6v6" />
      </svg>
    );
  }
  if (kind === 'haul') {
    return (
      <svg {...common}>
        <path d="M3 8l9-4 9 4-9 4-9-4z" />
        <path d="M3 8v8l9 4 9-4V8" />
        <path d="M12 12v8" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M4 8h13" />
      <path d="M14 5l3 3-3 3" />
      <path d="M20 16H7" />
      <path d="M10 13l-3 3 3 3" />
    </svg>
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
        <span className={cx('mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border', lead.urgent ? 'border-amber-400/40 bg-amber-400/10 text-amber-200' : 'border-cyan-400/30 bg-cyan-400/10 text-cyan-200')}>
          <LeadIcon kind={lead.kind} />
        </span>
        <div className="min-w-0">
          <p className="font-ui text-ui-2xs font-semibold uppercase tracking-wider text-ink-subtle">{KIND_LABEL[lead.kind]}</p>
          <h3 className="font-ui text-ui-base font-semibold text-ink-strong">{lead.title}</h3>
        </div>
      </div>
      <p className="font-ui text-ui-sm leading-relaxed text-ink-muted">{lead.reason}</p>
      <OrderFacts fleetName={lead.fleetName} hops={hops} travelSeconds={lead.travelSeconds} legSecurity={lead.legSecurity} payoff={lead.payoff} />
      <div className="flex items-center gap-2">
        <ActionButton tone="primary" onClick={onConfirm} className="flex-1">Confirm</ActionButton>
        <ActionButton tone="ghost" onClick={onDismiss}>Not now</ActionButton>
      </div>
      <button type="button" onClick={onBack} className="self-start font-ui text-ui-xs text-ink-subtle hover:text-ink">← All next moves</button>
    </div>
  );
}

/**
 * <summary>The map's short list of suggested next moves. Picking one opens a preview card with the fleet, route, travel time and payoff, and Confirm gives the order.</summary>
 * <param name="selectedId">The lead being previewed, or null to show the list.</param>
 * <param name="onSelect">Called with a lead to preview it, or null to go back to the list.</param>
 * <param name="onConfirm">Gives the lead's order and reports what happened.</param>
 * <param name="onDismiss">Sets a lead aside for this session.</param>
 */
export function LeadsPanel({ leads, selectedId, onSelect, onConfirm, onDismiss, className }: {
  leads: Lead[];
  selectedId: string | null;
  onSelect: (lead: Lead | null) => void;
  onConfirm: (lead: Lead) => LeadOutcome;
  onDismiss: (id: string) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(true);
  const [feedback, setFeedback] = useState<LeadOutcome | null>(null);
  const selected = leads.find(lead => lead.id === selectedId) ?? null;
  const urgent = leads.filter(lead => lead.urgent).length;

  const confirm = (lead: Lead) => {
    setFeedback(onConfirm(lead));
    onSelect(null);
  };

  return (
    <section aria-label="Next moves" className={cx('flex flex-col', className)}>
      <button
        type="button"
        onClick={() => { setOpen(value => !value); setFeedback(null); }}
        aria-expanded={open}
        className="flex items-center gap-2 px-4 py-2.5 text-left"
      >
        <span className="flex-1 font-ui text-ui-2xs font-semibold uppercase tracking-wider text-ink-subtle">Next moves</span>
        {urgent > 0 && <StatusDot status="pending" label={`${urgent} need you soon`} />}
        <span className="font-num text-ui-xs text-ink-muted">{leads.length}</span>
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
          {leads.length === 0 && <p className="px-4 pb-2 font-ui text-ui-sm text-ink-subtle">Nothing needs you right now.</p>}
          {leads.map(lead => {
            const payoff = payoffText(lead.payoff);
            return (
              <button
                key={lead.id}
                type="button"
                onClick={() => { setFeedback(null); onSelect(lead); }}
                className="group flex items-center gap-2.5 px-4 py-2 text-left hover:bg-surface-700/50"
              >
                <span className={cx('shrink-0', lead.urgent ? 'text-amber-200' : 'text-cyan-300')}><LeadIcon kind={lead.kind} size={15} /></span>
                <span className="min-w-0 flex-1 truncate font-ui text-ui-sm text-ink group-hover:text-ink-strong">{lead.title}</span>
                {payoff && <span className="shrink-0 font-num text-ui-xs text-emerald-300/90">{payoff}</span>}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
