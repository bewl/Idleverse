export type Status = 'active' | 'done' | 'pending' | 'queued' | 'idle' | 'danger';

export interface StatusTokens {
  dot: string;
  fill: string;
  text: string;
  soft: string;
  border: string;
}

export const STATUS_TOKENS: Record<Status, StatusTokens> = {
  active: { dot: 'bg-status-active', fill: 'bg-status-active', text: 'text-cyan-300', soft: 'bg-status-active/10', border: 'border-status-active/45' },
  done: { dot: 'bg-status-done', fill: 'bg-status-done', text: 'text-emerald-300', soft: 'bg-status-done/10', border: 'border-status-done/45' },
  pending: { dot: 'bg-status-pending', fill: 'bg-status-pending', text: 'text-amber-300', soft: 'bg-status-pending/10', border: 'border-status-pending/45' },
  queued: { dot: 'bg-status-queued', fill: 'bg-status-queued', text: 'text-violet-300', soft: 'bg-status-queued/10', border: 'border-status-queued/45' },
  idle: { dot: 'bg-status-idle', fill: 'bg-status-idle', text: 'text-ink-subtle', soft: 'bg-status-idle/10', border: 'border-status-idle/35' },
  danger: { dot: 'bg-status-danger', fill: 'bg-status-danger', text: 'text-red-300', soft: 'bg-status-danger/10', border: 'border-status-danger/45' },
};

export const STATUS_LABELS: Record<Status, string> = {
  active: 'Active',
  done: 'Complete',
  pending: 'Waiting',
  queued: 'Queued',
  idle: 'Idle',
  danger: 'Alert',
};

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}
