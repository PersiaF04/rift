import { checkSafeText } from './guard.ts';
import { interpolate, renderPlain } from './templates.ts';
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

export async function composeKeeperMessage(
  deps: KeeperDeps,
  template: KeeperTemplate,
  facts: KeeperFacts,
  context?: string,
): Promise<KeeperMessage> {
  const plain = renderPlain(template, facts);
  const safeSlots = Object.entries(template.slots).filter(([, s]) => s.kind === 'model').map(([k]) => k);
  if (safeSlots.length === 0) return fallback(plain, 'no_model_slots');

  if (context && !checkSafeText(context).safe) return fallback(plain, 'unsafe_prompt');
  for (const v of Object.values(facts)) {
    if (typeof v === 'string' && !checkSafeText(v).safe) return fallback(plain, 'unsafe_prompt');
  }

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;
  let filled: Record<string, string>;
  try {
    const req: SlotFillRequest = { templateId: template.id, safeSlots, facts, context };
    const timeout = new Promise<typeof TIMEOUT>((resolve) => {
      timer = setTimeout(() => { timedOut = true; controller.abort(); resolve(TIMEOUT); }, deps.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    });
    const res = await Promise.race([deps.model.fillSlots(req, controller.signal), timeout]);
    if (res === TIMEOUT) return fallback(plain, 'timeout');
    filled = res;
  } catch {
    return fallback(plain, timedOut ? 'timeout' : 'model_error');
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }

  if (!filled || typeof filled !== 'object' || Array.isArray(filled)) return fallback(plain, 'invalid_slot');
  const safeSet = new Set(safeSlots);
  for (const key of Object.keys(filled)) {
    if (!safeSet.has(key)) return fallback(plain, 'invalid_slot');
  }

  const values: Record<string, string | number> = Object.create(null);
  for (const [k, s] of Object.entries(template.slots)) {
    if (s.kind === 'data' && Object.hasOwn(facts, k)) values[k] = facts[k];
  }
  for (const slot of safeSlots) {
    if (!Object.hasOwn(filled, slot) || typeof filled[slot] !== 'string') return fallback(plain, 'invalid_slot');
    const clean = filled[slot].trim();
    const maxLen = template.slots[slot]?.maxLength ?? DEFAULT_MAX_LEN;
    if (clean.length === 0 || clean.length > maxLen) return fallback(plain, 'invalid_slot');
    if (!checkSafeText(clean).safe) return fallback(plain, 'unsafe_output');
    values[slot] = clean;
  }
  return { text: interpolate(template.templated, values), usedModel: true };
}
