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

const isId = (v: unknown): v is string => typeof v === 'string' && ID_RE.test(v);
const isIsoDate = (v: unknown): v is string => typeof v === 'string' && ISO_RE.test(v) && !Number.isNaN(Date.parse(v));

function parsePropValue(k: string, v: unknown): ParseResult<string | number | boolean> {
  const allowed = enumValues(k);
  if (allowed) return typeof v === 'string' && allowed.has(v) ? { ok: true, value: v } : { ok: false, error: `invalid enum prop: ${k}` };
  if (NUM_PROPS.has(k)) return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? { ok: true, value: v } : { ok: false, error: `invalid numeric prop: ${k}` };
  if (BOOL_PROPS.has(k)) return typeof v === 'boolean' ? { ok: true, value: v } : { ok: false, error: `invalid boolean prop: ${k}` };
  return { ok: false, error: `disallowed prop: ${k}` };
}

function parseProps(rawProps: unknown): ParseResult<EventProps> {
  if (!isRecord(rawProps)) return { ok: false, error: 'props must be an object' };
  const props: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(rawProps)) {
    const parsed = parsePropValue(k, v);
    if (!parsed.ok) return parsed;
    props[k] = parsed.value;
  }
  return { ok: true, value: props as EventProps };
}

const isEventName = (v: unknown): v is EventName => typeof v === 'string' && EVENT_SET.has(v);
const disallowedKey = (o: Record<string, unknown>): string | undefined => Object.keys(o).find((k) => !TOP_KEYS.has(k));

export function parseAnalyticsEvent(input: unknown): ParseResult<AnalyticsEvent> {
  if (!isRecord(input)) return { ok: false, error: 'event must be an object' };
  const badKey = disallowedKey(input);
  if (badKey) return { ok: false, error: `disallowed field: ${badKey}` };
  const eventId = own(input, 'eventId');
  const eventName = own(input, 'eventName');
  const subjectId = own(input, 'subjectId');
  const occurredAt = own(input, 'occurredAt');
  const schemaVersion = own(input, 'schemaVersion');
  if (!isId(eventId)) return { ok: false, error: 'invalid eventId' };
  if (!isEventName(eventName)) return { ok: false, error: 'unknown eventName' };
  if (!isId(subjectId)) return { ok: false, error: 'invalid subjectId' };
  if (!isIsoDate(occurredAt)) return { ok: false, error: 'invalid occurredAt' };
  if (schemaVersion !== EVENT_SCHEMA_VERSION) return { ok: false, error: 'unsupported schemaVersion' };
  const props = parseProps(Object.hasOwn(input, 'props') ? input.props : {});
  if (!props.ok) return props;
  return { ok: true, value: { eventId, eventName, subjectId, occurredAt, schemaVersion, props: props.value } };
}
