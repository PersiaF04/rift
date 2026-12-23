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
/** A first instant past nowMs that is outside quiet hours, found from the local end-of-quiet time. */
function firstAwakeAfter(nowMs: number, qh: QuietHours, fmt: Intl.DateTimeFormat): number {
  const p = zoned(nowMs, fmt), addDay = p.h * 60 + p.min >= qh.endMinute ? 1 : 0;
  const guess = Date.UTC(p.y, p.m - 1, p.d + addDay, Math.floor(qh.endMinute / 60), qh.endMinute % 60);
  const t2 = guess - offsetAt(guess - offsetAt(guess, fmt), fmt);
  let hi = t2 > nowMs && !isQuiet(t2, qh, fmt) ? t2 : guess - offsetAt(nowMs, fmt);
  while (hi <= nowMs || isQuiet(hi, qh, fmt)) hi += HOUR;
  return hi;
}
/** Binary-search to the first non-quiet minute in (lo, hi] (handles DST spring-forward gaps). */
function firstAwakeMinute(lo: number, hi: number, qh: QuietHours, fmt: Intl.DateTimeFormat): number {
  if (!isQuiet(hi - MIN, qh, fmt)) {
    while (hi - lo > MIN) {
      const mid = Math.floor((lo + hi) / (2 * MIN)) * MIN;
      if (isQuiet(mid, qh, fmt)) lo = mid; else hi = mid;
    }
  }
  return hi;
}
function endOfQuiet(nowMs: number, qh: QuietHours | undefined, fmt: Intl.DateTimeFormat): number {
  if (!qh || !isQuiet(nowMs, qh, fmt)) return nowMs;
  const hi = firstAwakeAfter(nowMs, qh, fmt);
  return firstAwakeMinute(Math.floor(nowMs / MIN) * MIN, Math.ceil(hi / MIN) * MIN, qh, fmt);
}
/** The weight for a local hour; validate() has already checked the pattern has 24 finite entries. */
const weightAt = (pattern: readonly number[], hour: number): number => pattern[hour] ?? 0;

function requireFinite(value: number, ok: (v: number) => boolean, message: string): void {
  if (!Number.isFinite(value) || !ok(value)) throw new RangeError(message);
}
function validatePrefs(prefs: ScheduleInput['prefs']): void {
  requireFinite(prefs.weeklyCap, (v) => v >= 0, 'weeklyCap must be >= 0');
  const qh = prefs.quietHours;
  if (qh && [qh.startMinute, qh.endMinute].some((m) => !Number.isInteger(m) || m < 0 || m > 1439)) throw new RangeError('quietHours minutes must be integers in 0..1439');
  const pattern = prefs.energyPattern;
  if (pattern && (pattern.length !== 24 || pattern.some((w) => !Number.isFinite(w)))) throw new RangeError('energyPattern must have 24 finite numbers');
}
function validate({ now, prefs, sentThisWeek, windowHours = 24 }: ScheduleInput): void {
  requireFinite(now.getTime(), () => true, 'now must be a valid Date');
  validatePrefs(prefs);
  requireFinite(sentThisWeek, (v) => v >= 0, 'sentThisWeek must be >= 0');
  requireFinite(windowHours, (v) => v > 0, 'windowHours must be > 0');
}

/** The top-of-hour instant in the window with the highest energy weight, starting from earliest. */
function bestEnergySlot(earliest: number, limitMs: number, pattern: readonly number[], qh: QuietHours | undefined, fmt: Intl.DateTimeFormat): number {
  let bestMs = earliest, bestScore = weightAt(pattern, zoned(earliest, fmt).h), cursor = earliest;
  while (cursor < limitMs) {
    const p = zoned(cursor, fmt);
    const nextHour = cursor + (60 - p.min) * MIN - p.s * 1000 - (cursor % 1000);
    if (nextHour > limitMs) break;
    cursor = isQuiet(nextHour, qh, fmt) ? endOfQuiet(nextHour, qh, fmt) : nextHour;
    if (cursor > limitMs) break;
    const score = weightAt(pattern, zoned(cursor, fmt).h);
    if (score > bestScore) { bestScore = score; bestMs = cursor; }
  }
  return bestMs;
}

function deferral(sendMs: number, nowMs: number, earliest: number): Extract<ScheduleDecision, { action: 'send' }>['deferredBy'] {
  if (sendMs === nowMs) return 'none';
  return sendMs === earliest ? 'quiet_hours' : 'energy_pattern';
}

export function scheduleNotification(input: ScheduleInput): ScheduleDecision {
  validate(input);
  const { now, kind, prefs, sentThisWeek, urgent = false, windowHours = 24 } = input;
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: prefs.timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  if (prefs.enabledKinds?.[kind] === false) return { action: 'skip', reason: 'kind_disabled' };
  if (sentThisWeek >= prefs.weeklyCap) return { action: 'skip', reason: 'weekly_cap' };

  const nowMs = now.getTime(), earliest = endOfQuiet(nowMs, prefs.quietHours, fmt), pattern = prefs.energyPattern;
  if (urgent || !pattern) return { action: 'send', sendAt: new Date(earliest), deferredBy: deferral(earliest, nowMs, earliest) };

  const bestMs = bestEnergySlot(earliest, nowMs + windowHours * HOUR, pattern, prefs.quietHours, fmt);
  return { action: 'send', sendAt: new Date(bestMs), deferredBy: deferral(bestMs, nowMs, earliest) };
}
