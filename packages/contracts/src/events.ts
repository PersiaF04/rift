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
const isIso = (v: unknown): v is string => typeof v === 'string' && ISO_RE.test(v) && !Number.isNaN(Date.parse(v));

// Checked in this order, so the first failing field names the error.
const FIELD_CHECKS: ReadonlyArray<readonly [string, (v: unknown) => boolean, string]> = [
  ['eventId', isId, 'invalid eventId'],
  ['eventName', (v) => typeof v === 'string' && EVENT_SET.has(v), 'unknown eventName'],
  ['subjectId', isId, 'invalid subjectId'],
  ['occurredAt', isIso, 'invalid occurredAt'],
  ['schemaVersion', (v) => v === EVENT_SCHEMA_VERSION, 'unsupported schemaVersion'],
];

function topLevelError(input: Record<string, unknown>): string | undefined {
  for (const k of Object.keys(input)) if (!TOP_KEYS.has(k)) return `disallowed field: ${k}`;
  for (const [k, check, error] of FIELD_CHECKS) if (!check(own(input, k))) return error;
  return undefined;
}

function propError(k: string, v: unknown): string | undefined {
  const allowed = enumValues(k);
  if (allowed) return typeof v === 'string' && allowed.has(v) ? undefined : `invalid enum prop: ${k}`;
  if (NUM_PROPS.has(k)) return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? undefined : `invalid numeric prop: ${k}`;
  if (BOOL_PROPS.has(k)) return typeof v === 'boolean' ? undefined : `invalid boolean prop: ${k}`;
  return `disallowed prop: ${k}`;
}

function parseProps(rawProps: unknown): ParseResult<EventProps> {
  if (!isRecord(rawProps)) return { ok: false, error: 'props must be an object' };
  const props: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rawProps)) {
    const error = propError(k, v);
    if (error) return { ok: false, error };
    props[k] = v;
  }
  return { ok: true, value: props as EventProps };
}

export function parseAnalyticsEvent(input: unknown): ParseResult<AnalyticsEvent> {
  if (!isRecord(input)) return { ok: false, error: 'event must be an object' };
  const error = topLevelError(input);
  if (error) return { ok: false, error };
  const props = parseProps(Object.hasOwn(input, 'props') ? input.props : {});
  if (!props.ok) return props;
  // topLevelError proved these four are valid strings.
  const { eventId, eventName, subjectId, occurredAt } = input as Record<'eventId' | 'eventName' | 'subjectId' | 'occurredAt', string>;
  return { ok: true, value: { eventId, eventName: eventName as EventName, subjectId, occurredAt, schemaVersion: EVENT_SCHEMA_VERSION, props: props.value } };
}
