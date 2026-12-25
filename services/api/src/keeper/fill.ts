import { checkSafeText } from './guard.ts';
import { dataFacts, interpolate, renderPlain } from './templates.ts';
import type { KeeperFacts, KeeperTemplate } from './templates.ts';

export type SlotFillRequest = { templateId: string; safeSlots: readonly string[]; facts: KeeperFacts; context?: string | undefined };
export interface KeeperModel { fillSlots(req: SlotFillRequest, signal: AbortSignal): Promise<Record<string, string>>; }
export type FallbackReason = 'no_model_slots' | 'unsafe_prompt' | 'model_error' | 'timeout' | 'invalid_slot' | 'unsafe_output';
export type KeeperMessage = { text: string; usedModel: boolean; fallbackReason?: FallbackReason };
export type KeeperDeps = { model: KeeperModel; timeoutMs?: number };

export const DEFAULT_TIMEOUT_MS = 1_500;
const DEFAULT_MAX_LEN = 80;
const TIMEOUT = Symbol('timeout');
const fallback = (text: string, fallbackReason: FallbackReason): KeeperMessage => ({ text, usedModel: false, fallbackReason });

type Filled = Record<string, string>;

/** True when the context or any string fact trips the guard; the model never sees unsafe input. */
function hasUnsafeInput(facts: KeeperFacts, context: string | undefined): boolean {
  if (context && !checkSafeText(context).safe) return true;
  return Object.values(facts).some((v) => typeof v === 'string' && !checkSafeText(v).safe);
}

/** Asks the model for the slots, aborting it after timeoutMs; any failure becomes a fallback reason. */
async function fillWithTimeout(deps: KeeperDeps, req: SlotFillRequest): Promise<{ filled: Filled } | { reason: FallbackReason }> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;
  try {
    const timeout = new Promise<typeof TIMEOUT>((resolve) => {
      timer = setTimeout(() => { timedOut = true; controller.abort(); resolve(TIMEOUT); }, deps.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    });
    const res = await Promise.race([deps.model.fillSlots(req, controller.signal), timeout]);
    return res === TIMEOUT ? { reason: 'timeout' } : { filled: res };
  } catch {
    return { reason: timedOut ? 'timeout' : 'model_error' };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/** The output must be a plain object holding only the model slots. */
function hasOnlySafeKeys(filled: unknown, safeSlots: readonly string[]): filled is Filled {
  if (!filled || typeof filled !== 'object' || Array.isArray(filled)) return false;
  const safeSet = new Set(safeSlots);
  return Object.keys(filled).every((key) => safeSet.has(key));
}

/** The trimmed slot value, or why it cannot be used: missing, empty, too long or unsafe. */
function cleanSlotValue(template: KeeperTemplate, filled: Filled, slot: string): { value: string } | { reason: FallbackReason } {
  if (!Object.hasOwn(filled, slot) || typeof filled[slot] !== 'string') return { reason: 'invalid_slot' };
  const clean = filled[slot].trim();
  const maxLen = template.slots[slot]?.maxLength ?? DEFAULT_MAX_LEN;
  if (clean.length === 0 || clean.length > maxLen) return { reason: 'invalid_slot' };
  return checkSafeText(clean).safe ? { value: clean } : { reason: 'unsafe_output' };
}

export async function composeKeeperMessage(
  deps: KeeperDeps,
  template: KeeperTemplate,
  facts: KeeperFacts,
  context?: string,
): Promise<KeeperMessage> {
  const plain = renderPlain(template, facts);
  const safeSlots = Object.entries(template.slots).filter(([, s]) => s.kind === 'model').map(([k]) => k);
  if (safeSlots.length === 0) return fallback(plain, 'no_model_slots');
  if (hasUnsafeInput(facts, context)) return fallback(plain, 'unsafe_prompt');

  const res = await fillWithTimeout(deps, { templateId: template.id, safeSlots, facts, context });
  if ('reason' in res) return fallback(plain, res.reason);
  if (!hasOnlySafeKeys(res.filled, safeSlots)) return fallback(plain, 'invalid_slot');

  const values = dataFacts(template, facts);
  for (const slot of safeSlots) {
    const slotValue = cleanSlotValue(template, res.filled, slot);
    if ('reason' in slotValue) return fallback(plain, slotValue.reason);
    values[slot] = slotValue.value;
  }
  return { text: interpolate(template.templated, values), usedModel: true };
}
