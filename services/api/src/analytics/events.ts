import { parseAnalyticsEvent } from '../../../../packages/contracts/src/events.ts';
import type { AnalyticsConsent, AnalyticsEvent, ConsentStatus } from '../../../../packages/contracts/src/events.ts';

export interface ConsentStore {
  getConsent(subjectId: string): Promise<ConsentStatus>;
  setConsent(record: AnalyticsConsent): Promise<void>;
}
export interface EventSink { write(event: AnalyticsEvent): Promise<void> }
export type EmitResult =
  | { sent: true; event: AnalyticsEvent }
  | { sent: false; reason: 'invalid_event'; error: string }
  | { sent: false; reason: 'no_consent' };

/** Validates an event against the privacy schema and sends it only when analytics consent is granted. */
export function createAnalyticsEmitter(deps: { consentStore: ConsentStore; sink: EventSink }) {
  return {
    async emit(input: unknown): Promise<EmitResult> {
      const parsed = parseAnalyticsEvent(input);
      if (!parsed.ok) return { sent: false, reason: 'invalid_event', error: parsed.error };
      if ((await deps.consentStore.getConsent(parsed.value.subjectId)) !== 'granted') return { sent: false, reason: 'no_consent' };
      await deps.sink.write(parsed.value);
      return { sent: true, event: parsed.value };
    },
  };
}
