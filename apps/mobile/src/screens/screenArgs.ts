import type { Params } from '../navigation/linking.ts';

/** The params that pick what a screen loads: a change to any of them reloads it. */
export const LOAD_KEYS = ['noCamera', 'riftId', 'proofId', 'appealId', 'ledgerId', 'householdId', 'duelId', 'day', 'rank', 'code'] as const;

/** useScreen is called as (name, params), (name, preview) or (name, preview, riftId or params). */
export function screenArgs(paramsOrPreview?: Params | string, paramsOrRiftId?: Params | string): { params: Params; preview: string | undefined } {
  const extra: Params = typeof paramsOrRiftId === 'string' ? { riftId: paramsOrRiftId } : paramsOrRiftId;
  if (typeof paramsOrPreview === 'string') return { params: { ...extra, state: paramsOrPreview }, preview: paramsOrPreview };
  const params = paramsOrPreview ?? extra;
  return { params, preview: params?.state };
}

export const loadKeyValues = (params: Params) => LOAD_KEYS.map((k) => params?.[k]);
