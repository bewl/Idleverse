export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function formatCountdown(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return 'done';
  const total = Math.ceil(seconds);
  if (total < 60) return `${total}s`;

  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;

  if (days > 0) return `${days}d ${String(hours).padStart(2, '0')}h`;
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  return `${minutes}m ${String(secs).padStart(2, '0')}s`;
}

export function formatRate(perSecond: number, unit = ''): string {
  if (!Number.isFinite(perSecond) || perSecond === 0) return unit ? `0 ${unit}/s` : '0/s';
  const sign = perSecond > 0 ? '+' : '−';
  const magnitude = Math.abs(perSecond);
  const digits = magnitude >= 100 ? 0 : magnitude >= 10 ? 1 : 2;
  const text = magnitude.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return unit ? `${sign}${text} ${unit}/s` : `${sign}${text}/s`;
}

export function formatPercent(fraction: number): string {
  return `${Math.round(clamp01(fraction) * 100)}%`;
}

export function timerProgress(endsAt: number, durationSeconds: number, now: number): { remaining: number; fraction: number } {
  const remaining = Math.max(0, (endsAt - now) / 1000);
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return { remaining, fraction: remaining > 0 ? 0 : 1 };
  return { remaining, fraction: clamp01(1 - remaining / durationSeconds) };
}
