import { createHash } from 'node:crypto';
import type { Queryable } from '../db/ports.ts';

export type EvalReason = 'disabled' | 'override' | 'rollout' | 'variant' | 'missing';
export interface FlagDef {
  key: string;
  enabled: boolean;
  variants: readonly string[];
  rolloutPct: number;
  fallback: string;
  overrides?: Readonly<Record<string, string>> | undefined;
}
export interface FlagResult { key: string; enabled: boolean; variant: string; reason: EvalReason }
export interface FlagStore { load(): Promise<ReadonlyMap<string, FlagDef>> }
export interface MemoryFlagStore extends FlagStore { set(flag: FlagDef): void; delete(key: string): void }
export interface FlagEvaluatorDeps { store: FlagStore; now?: () => number; ttlMs?: number }
export interface FlagEvaluator {
  evaluate(key: string, playerId: string, fallback?: string): Promise<FlagResult>;
  evaluateAll(playerId: string): Promise<Record<string, FlagResult>>;
  refresh(): Promise<void>;
}

export const DEFAULT_FLAG_TTL_MS = 5_000;

/** Pure deterministic evaluation: kill switch, per-player override, then rollout bucket + variant. */
export function evaluateFlag(flag: FlagDef, playerId: string): FlagResult {
  if (!flag.enabled) return { key: flag.key, enabled: false, variant: flag.fallback, reason: 'disabled' };
  const override = flag.overrides && Object.hasOwn(flag.overrides, playerId) ? flag.overrides[playerId] : undefined;
  if (override !== undefined) return { key: flag.key, enabled: true, variant: override, reason: 'override' };
  const pct = Number.isFinite(flag.rolloutPct) ? Math.max(0, Math.min(100, flag.rolloutPct)) : 0;
  const digest = createHash('sha256').update(`${flag.key}:${playerId}`).digest();
  if (digest.readUInt32BE(0) % 100 >= pct) {
    return { key: flag.key, enabled: false, variant: flag.fallback, reason: 'rollout' };
  }
  // With no variants the index is NaN, so the fallback serves.
  const variant = flag.variants[digest.readUInt32BE(4) % flag.variants.length] ?? flag.fallback;
  return { key: flag.key, enabled: true, variant, reason: 'variant' };
}

export function createMemoryFlagStore(initial: readonly FlagDef[] = []): MemoryFlagStore {
  const clone = (f: FlagDef): FlagDef => ({ ...f, variants: [...f.variants], overrides: f.overrides ? { ...f.overrides } : undefined });
  const map = new Map<string, FlagDef>(initial.map((f) => [f.key, clone(f)]));
  return {
    async load() { return new Map(map); },
    set(flag) { map.set(flag.key, clone(flag)); },
    delete(key) { map.delete(key); },
  };
}

export function createSqlFlagStore(db: Queryable): FlagStore {
  return {
    async load() {
      const { rows } = await db.query('SELECT key, enabled, variants, rollout_pct, fallback, overrides FROM feature_flags');
      const out = new Map<string, FlagDef>();
      for (const r of rows) {
        const key = String(r.key);
        out.set(key, {
          key,
          enabled: Boolean(r.enabled),
          variants: Array.isArray(r.variants) ? r.variants.map(String) : [],
          rolloutPct: Number(r.rollout_pct ?? 0),
          fallback: String(r.fallback ?? 'off'),
          overrides: r.overrides && typeof r.overrides === 'object' ? (r.overrides as Record<string, string>) : undefined,
        });
      }
      return out;
    },
  };
}

export function createFlagEvaluator(deps: FlagEvaluatorDeps): FlagEvaluator {
  const now = deps.now ?? Date.now;
  const ttlMs = deps.ttlMs ?? DEFAULT_FLAG_TTL_MS;
  let cached: ReadonlyMap<string, FlagDef> | null = null;
  let expiresAt = -Infinity;
  let inflight: Promise<ReadonlyMap<string, FlagDef>> | null = null;

  async function snapshot(force = false): Promise<ReadonlyMap<string, FlagDef>> {
    if (!force && cached && now() < expiresAt) return cached;
    if (!inflight) {
      inflight = deps.store.load().then(
        (next) => { cached = next; expiresAt = now() + ttlMs; return next; },
        (err) => { if (cached) return cached; throw err; },
      ).finally(() => { inflight = null; });
    }
    return inflight;
  }

  return {
    async evaluate(key, playerId, fallback = 'off') {
      const flag = (await snapshot()).get(key);
      return flag ? evaluateFlag(flag, playerId) : { key, enabled: false, variant: fallback, reason: 'missing' };
    },
    async evaluateAll(playerId) {
      const out: Record<string, FlagResult> = Object.create(null);
      for (const [key, flag] of await snapshot()) out[key] = evaluateFlag(flag, playerId);
      return out;
    },
    async refresh() { await snapshot(true); },
  };
}
