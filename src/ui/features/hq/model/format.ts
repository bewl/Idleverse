const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;

function short(magnitude: number): string {
  if (magnitude >= 999_500_000) return `${(magnitude / 1_000_000_000).toFixed(2)}B`;
  if (magnitude >= 999_500) return `${(magnitude / 1_000_000).toFixed(magnitude >= 99_950_000 ? 0 : magnitude >= 9_995_000 ? 1 : 2)}M`;
  if (magnitude >= 1000) return `${(magnitude / 1000).toFixed(magnitude >= 99_950 ? 0 : 1)}K`;
  if (magnitude >= 10 || Number.isInteger(magnitude)) return String(Math.round(magnitude));
  return magnitude.toFixed(magnitude < 1 ? 2 : 1);
}

/** <summary>A number in short form, such as "1.25M" or "−3.4K".</summary> */
export function plain(value: number): string {
  const text = short(Math.abs(value));
  return value < 0 && text !== '0' && text !== '0.00' ? `−${text}` : text === '0.00' ? '0' : text;
}

/** <summary>A number in short form that always shows its sign unless it is zero.</summary> */
export function signed(value: number): string {
  const text = plain(value);
  return value > 0 && text !== '0' ? `+${text}` : text;
}

/** <summary>A whole number with thousands separated.</summary> */
export function full(value: number): string {
  const rounded = Math.round(value);
  return rounded < 0 ? `−${Math.abs(rounded).toLocaleString('en-US')}` : (rounded || 0).toLocaleString('en-US');
}

/** <summary>A price: two decimals under 10, one under 100, whole above.</summary> */
export function price(value: number): string {
  if (value >= 10_000) return plain(value);
  return value >= 100 ? full(value) : value.toFixed(value >= 10 ? 1 : 2);
}

/** <summary>A share as a whole percentage.</summary> */
export function percent(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}

/** <summary>A difference as a percentage with its sign.</summary> */
export function signedPercent(fraction: number): string {
  const whole = Math.round(fraction * 100);
  return `${whole > 0 ? '+' : whole < 0 ? '−' : ''}${Math.abs(whole).toLocaleString('en-US')}%`;
}

/** <summary>A length of time in its two largest units, such as "3h 05m".</summary> */
export function span(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return minutes < 10 && seconds % 60 ? `${minutes}m ${String(seconds % 60).padStart(2, '0')}s` : `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours <= 24) return minutes % 60 ? `${hours}h ${String(minutes % 60).padStart(2, '0')}m` : `${hours}h`;
  return hours % 24 ? `${Math.floor(hours / 24)}d ${String(hours % 24).padStart(2, '0')}h` : `${Math.floor(hours / 24)}d`;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** <summary>A moment as a day and time, such as "Tue 14:05", or as a date once it is a week or more from now.</summary>
 * <param name="nowMs">The time now, to tell days apart.</param> */
export function clock(atMs: number, nowMs: number): string {
  const at = new Date(atMs);
  if (Math.abs(nowMs - atMs) > 6.5 * 24 * HOUR_MS) return `${at.getDate()} ${MONTHS[at.getMonth()]}`;
  return `${DAYS[at.getDay()]} ${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
}

/** <summary>The day name of a moment.</summary> */
export function dayName(atMs: number): string {
  return DAYS[new Date(atMs).getDay()];
}

/** <summary>A count with its word, such as "1 fleet" or "3 fleets".</summary> */
export function count(value: number, word: string, many = `${word}s`): string {
  return `${full(value)} ${value === 1 ? word : many}`;
}

/** <summary>Milliseconds as hours, never below one minute so rates stay finite.</summary> */
export function hoursOf(ms: number): number {
  return Math.max(MINUTE_MS, ms) / HOUR_MS;
}

/** <summary>The first letter in upper case.</summary> */
export function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
