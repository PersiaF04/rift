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
const isTime = (v: unknown): boolean => typeof v === 'string' && ISO_RE.test(v) && !Number.isNaN(Date.parse(v));

type Envelope = { eventId: unknown; eventName: unknown; subjectId: unknown; occurredAt: unknown; schemaVersion: unknown };

/** The envelope's first problem, checked in this order on the values read once; undefined when it is valid. */
function envelopeError(e: Envelope): string | undefined {
  const checks: readonly [boolean, string][] = [
    [isId(e.eventId), 'invalid eventId'],
    [typeof e.eventName === 'string' && EVENT_SET.has(e.eventName), 'unknown eventName'],
    [isId(e.subjectId), 'invalid subjectId'],
    [isTime(e.occurredAt), 'invalid occurredAt'],
    [e.schemaVersion === EVENT_SCHEMA_VERSION, 'unsupported schemaVersion'],
  ];
  return checks.find(([ok]) => !ok)?.[1];
}

/** Why one prop is refused; undefined when it is allowed. */
function propError(k: string, v: unknown): string | undefined {
  const allowed = enumValues(k);
  if (allowed) return typeof v === 'string' && allowed.has(v) ? undefined : `invalid enum prop: ${k}`;
  if (NUM_PROPS.has(k)) return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? undefined : `invalid numeric prop: ${k}`;
  if (BOOL_PROPS.has(k)) return typeof v === 'boolean' ? undefined : `invalid boolean prop: ${k}`;
  return `disallowed prop: ${k}`;
}

export function parseAnalyticsEvent(input: unknown): ParseResult<AnalyticsEvent> {
  if (!isRecord(input)) return { ok: false, error: 'event must be an object' };
  const extra = Object.keys(input).find((k) => !TOP_KEYS.has(k));
  if (extra !== undefined) return { ok: false, error: `disallowed field: ${extra}` };
  // Each field is read once and the value checked is the value returned (Devin on #763: a getter may answer differently twice).
  const e: Envelope = { eventId: own(input, 'eventId'), eventName: own(input, 'eventName'), subjectId: own(input, 'subjectId'), occurredAt: own(input, 'occurredAt'), schemaVersion: own(input, 'schemaVersion') };
  const bad = envelopeError(e);
  if (bad !== undefined) return { ok: false, error: bad };
  const rawProps = Object.hasOwn(input, 'props') ? input.props : {};
  if (!isRecord(rawProps)) return { ok: false, error: 'props must be an object' };
  const entries = Object.entries(rawProps);
  for (const [k, v] of entries) {
    const why = propError(k, v);
    if (why !== undefined) return { ok: false, error: why };
  }
  return { ok: true, value: {
    eventId: e.eventId as string, eventName: e.eventName as EventName, subjectId: e.subjectId as string, occurredAt: e.occurredAt as string,
    schemaVersion: EVENT_SCHEMA_VERSION, props: Object.fromEntries(entries) as EventProps,
  } };
}
