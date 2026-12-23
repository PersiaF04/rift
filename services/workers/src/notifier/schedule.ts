// Notifier scheduling (E11.R3): quiet hours, per-kind toggles, weekly cap and
// smart send time from the player's energy pattern. Pure, zero-I/O; timezone
// and DST rules come from Intl.DateTimeFormat with IANA zones.

export type NotificationKind =
  | 'rota_turn' | 'rift_waiting' | 'proof_judged' | 'appeal_outcome'
  | 'rank_up' | 'ledger_ready' | 'duel_result';

export interface QuietHours { startMinute: number; endMinute: number }

export interface NotificationPrefs {
  timeZone: string;
  quietHours?: QuietHours;
  enabledKinds?: Partial<Record<NotificationKind, boolean>>;
  weeklyCap: number;
  energyPattern?: readonly number[]; // 24 hourly weights (local 0..23)
}

export interface ScheduleInput {
  now: Date;
  kind: NotificationKind;
  prefs: NotificationPrefs;
  sentThisWeek: number;
  urgent?: boolean;
  windowHours?: number;
}

export type ScheduleDecision =
  | { action: 'skip'; reason: 'kind_disabled' | 'weekly_cap' }
  | { action: 'send'; sendAt: Date; deferredBy: 'none' | 'quiet_hours' | 'energy_pattern' };

const MIN = 60_000, HOUR = 3_600_000;

function zoned(ms: number, fmt: Intl.DateTimeFormat) {
  const parts = fmt.formatToParts(ms);
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return { y: n('year'), m: n('month'), d: n('day'), h: n('hour'), min: n('minute'), s: n('second') };
}
function offsetAt(ms: number, fmt: Intl.DateTimeFormat): number {
  const p = zoned(ms, fmt);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s) - Math.floor(ms / 1000) * 1000;
}
function isQuiet(ms: number, qh: QuietHours | undefined, fmt: Intl.DateTimeFormat): boolean {
  if (!qh || qh.startMinute === qh.endMinute) return false;
  const p = zoned(ms, fmt), m = p.h * 60 + p.min;
  return qh.startMinute < qh.endMinute ? m >= qh.startMinute && m < qh.endMinute : m >= qh.startMinute || m < qh.endMinute;
}
function endOfQuiet(nowMs: number, qh: QuietHours | undefined, fmt: Intl.DateTimeFormat): number {
  if (!qh || !isQuiet(nowMs, qh, fmt)) return nowMs;
  const p = zoned(nowMs, fmt), addDay = p.h * 60 + p.min >= qh.endMinute ? 1 : 0;
  const guess = Date.UTC(p.y, p.m - 1, p.d + addDay, Math.floor(qh.endMinute / 60), qh.endMinute % 60);
  const t2 = guess - offsetAt(guess - offsetAt(guess, fmt), fmt);
  let hi = t2 > nowMs && !isQuiet(t2, qh, fmt) ? t2 : guess - offsetAt(nowMs, fmt);
  while (hi <= nowMs || isQuiet(hi, qh, fmt)) hi += HOUR;
  // Binary-search to the first non-quiet minute (handles DST spring-forward gaps).
  let lo = Math.floor(nowMs / MIN) * MIN;
  hi = Math.ceil(hi / MIN) * MIN;
  if (!isQuiet(hi - MIN, qh, fmt)) {
    while (hi - lo > MIN) {
      const mid = Math.floor((lo + hi) / (2 * MIN)) * MIN;
      if (isQuiet(mid, qh, fmt)) lo = mid; else hi = mid;
    }
  }
  return hi;
}
/** The weight for a local hour; validate() has already checked the pattern has 24 finite entries. */
const weightAt = (pattern: readonly number[], hour: number): number => pattern[hour] ?? 0;

function validate({ now, prefs, sentThisWeek, windowHours = 24 }: ScheduleInput): void {
  if (!Number.isFinite(now.getTime())) throw new RangeError('now must be a valid Date');
  if (!Number.isFinite(prefs.weeklyCap) || prefs.weeklyCap < 0) throw new RangeError('weeklyCap must be >= 0');
  if (!Number.isFinite(sentThisWeek) || sentThisWeek < 0) throw new RangeError('sentThisWeek must be >= 0');
  if (!Number.isFinite(windowHours) || windowHours <= 0) throw new RangeError('windowHours must be > 0');
  const qh = prefs.quietHours;
  if (qh && [qh.startMinute, qh.endMinute].some((m) => !Number.isInteger(m) || m < 0 || m > 1439)) throw new RangeError('quietHours minutes must be integers in 0..1439');
  if (prefs.energyPattern && (prefs.energyPattern.length !== 24 || prefs.energyPattern.some((w) => !Number.isFinite(w)))) throw new RangeError('energyPattern must have 24 finite numbers');
}

export function scheduleNotification(input: ScheduleInput): ScheduleDecision {
  validate(input);
  const { now, kind, prefs, sentThisWeek, urgent = false, windowHours = 24 } = input;
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: prefs.timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  if (prefs.enabledKinds?.[kind] === false) return { action: 'skip', reason: 'kind_disabled' };
  if (sentThisWeek >= prefs.weeklyCap) return { action: 'skip', reason: 'weekly_cap' };

  const nowMs = now.getTime(), earliest = endOfQuiet(nowMs, prefs.quietHours, fmt), pattern = prefs.energyPattern;
  if (urgent || !pattern) return { action: 'send', sendAt: new Date(earliest), deferredBy: earliest === nowMs ? 'none' : 'quiet_hours' };

  let bestMs = earliest, bestScore = weightAt(pattern, zoned(earliest, fmt).h), cursor = earliest;
  const limitMs = nowMs + windowHours * HOUR;
  while (cursor < limitMs) {
    const p = zoned(cursor, fmt);
    const nextHour = cursor + (60 - p.min) * MIN - p.s * 1000 - (cursor % 1000);
    if (nextHour > limitMs) break;
    cursor = isQuiet(nextHour, prefs.quietHours, fmt) ? endOfQuiet(nextHour, prefs.quietHours, fmt) : nextHour;
    if (cursor > limitMs) break;
    const score = weightAt(pattern, zoned(cursor, fmt).h);
    if (score > bestScore) { bestScore = score; bestMs = cursor; }
  }
  return { action: 'send', sendAt: new Date(bestMs), deferredBy: bestMs === nowMs ? 'none' : bestMs === earliest ? 'quiet_hours' : 'energy_pattern' };
}
