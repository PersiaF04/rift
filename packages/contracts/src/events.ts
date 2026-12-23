export const EVENT_SCHEMA_VERSION = '0.1.0';

export const EVENT_NAMES = [
  'install', 'onboarding_complete', 'first_rift_cleared',
  'household_created', 'rota_generated', 'week2_rota_active',
  'paywall_viewed', 'checkout_started', 'subscription_active',
  'rift_opened', 'proof_submitted', 'appeal_opened', 'rank_up',
] as const;

export type EventName = (typeof EVENT_NAMES)[number];
export type ConsentStatus = 'granted' | 'denied' | 'unset';
export interface AnalyticsConsent { subjectId: string; analytics: ConsentStatus; updatedAt: string }

export interface EventProps {
  platform?: 'ios' | 'android' | 'web';
  surface?: 'mobile' | 'web';
  taskType?: 'dishes' | 'desk' | 'laundry' | 'coding' | 'study' | 'reading';
  rank?: 'E' | 'D' | 'C' | 'B' | 'A' | 'S';
  planTier?: 'free' | 'paid';
  experimentVariant?: 'control' | 'variant_a' | 'variant_b';
  step?: number;
  durationMs?: number;
  householdSize?: number;
  isOffline?: boolean;
}

export interface AnalyticsEvent {
  eventId: string;
  eventName: EventName;
  subjectId: string;
  occurredAt: string;
  schemaVersion: typeof EVENT_SCHEMA_VERSION;
  props: EventProps;
}

export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string };

const EVENT_SET = new Set<string>(EVENT_NAMES);
const TOP_KEYS = new Set(['eventId', 'eventName', 'subjectId', 'occurredAt', 'schemaVersion', 'props']);
const ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/;
const ENUM_PROPS: Record<string, ReadonlySet<string>> = {
  platform: new Set(['ios', 'android', 'web']),
  surface: new Set(['mobile', 'web']),
  taskType: new Set(['dishes', 'desk', 'laundry', 'coding', 'study', 'reading']),
  rank: new Set(['E', 'D', 'C', 'B', 'A', 'S']),
  planTier: new Set(['free', 'paid']),
  experimentVariant: new Set(['control', 'variant_a', 'variant_b']),
};
const NUM_PROPS = new Set(['step', 'durationMs', 'householdSize']);
const BOOL_PROPS = new Set(['isOffline']);
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && !ArrayBuffer.isView(v) && !(v instanceof ArrayBuffer);
const own = (o: Record<string, unknown>, k: string): unknown => (Object.hasOwn(o, k) ? o[k] : undefined);

const enumValues = (k: string): ReadonlySet<string> | undefined => (Object.hasOwn(ENUM_PROPS, k) ? ENUM_PROPS[k] : undefined);

export function parseAnalyticsEvent(input: unknown): ParseResult<AnalyticsEvent> {
  if (!isRecord(input)) return { ok: false, error: 'event must be an object' };
  for (const k of Object.keys(input)) if (!TOP_KEYS.has(k)) return { ok: false, error: `disallowed field: ${k}` };
  const eventId = own(input, 'eventId');
  const eventName = own(input, 'eventName');
  const subjectId = own(input, 'subjectId');
  const occurredAt = own(input, 'occurredAt');
  const schemaVersion = own(input, 'schemaVersion');
  const rawProps = Object.hasOwn(input, 'props') ? input.props : {};
  if (typeof eventId !== 'string' || !ID_RE.test(eventId)) return { ok: false, error: 'invalid eventId' };
  if (typeof eventName !== 'string' || !EVENT_SET.has(eventName)) return { ok: false, error: 'unknown eventName' };
  if (typeof subjectId !== 'string' || !ID_RE.test(subjectId)) return { ok: false, error: 'invalid subjectId' };
  if (typeof occurredAt !== 'string' || !ISO_RE.test(occurredAt) || Number.isNaN(Date.parse(occurredAt))) return { ok: false, error: 'invalid occurredAt' };
  if (schemaVersion !== EVENT_SCHEMA_VERSION) return { ok: false, error: 'unsupported schemaVersion' };
  if (!isRecord(rawProps)) return { ok: false, error: 'props must be an object' };
  const props: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(rawProps)) {
    const allowed = enumValues(k);
    if (allowed) {
      if (typeof v !== 'string' || !allowed.has(v)) return { ok: false, error: `invalid enum prop: ${k}` };
    } else if (NUM_PROPS.has(k)) {
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return { ok: false, error: `invalid numeric prop: ${k}` };
    } else if (BOOL_PROPS.has(k)) {
      if (typeof v !== 'boolean') return { ok: false, error: `invalid boolean prop: ${k}` };
    } else return { ok: false, error: `disallowed prop: ${k}` };
    props[k] = v;
  }
  return { ok: true, value: { eventId, eventName: eventName as EventName, subjectId, occurredAt, schemaVersion, props: props as EventProps } };
}
