import { randomBytes } from 'node:crypto';
import type { LedgerPanel } from './narration.ts';
import type { LedgerStore } from './store.ts';

export type ShareVisibility = 'public' | 'unlisted';
export type SharePrivacy = { visibility: ShareVisibility; hideImages: boolean; hideHousehold: boolean };
export type ShareLinkRecord = {
  token: string; ledgerId: string; playerId: string; privacy: SharePrivacy;
  expiresAt: number; revokedAt: number | null; createdAt: number;
};
export type ShareLinkSummary = { token: string; ledgerId: string; privacy: SharePrivacy; expiresAt: string };
export type SharedLedgerView = { id: string; weekId: string; panels: LedgerPanel[]; createdAt: string };
export type ResolveShareResult =
  | { ok: true; ledger: SharedLedgerView; visibility: ShareVisibility; expiresAt: string }
  | { ok: false; reason: 'not_found' | 'expired' | 'revoked' };

/** Port. SQL revokes atomically with `UPDATE ... SET revoked_at = $now WHERE token = $1 AND player_id = $2 AND revoked_at IS NULL`. */
export interface ShareLinkStore {
  insert(record: ShareLinkRecord): Promise<void>;
  get(token: string): Promise<ShareLinkRecord | null>;
  revoke(token: string, playerId: string, now: number): Promise<boolean>;
}

export function createMemoryShareLinkStore(): ShareLinkStore {
  const rows = new Map<string, ShareLinkRecord>();
  return {
    async insert(rec) {
      if (rows.has(rec.token)) throw new Error('unique violation: share token');
      rows.set(rec.token, structuredClone(rec));
    },
    async get(token) {
      const hit = rows.get(token);
      return hit ? structuredClone(hit) : null;
    },
    async revoke(token, playerId, now) {
      const hit = rows.get(token);
      if (!hit || hit.playerId !== playerId || hit.revokedAt !== null) return false;
      hit.revokedAt = now;
      return true;
    },
  };
}

export type ShareLinkDeps = {
  ledgers: LedgerStore; links: ShareLinkStore; now: () => number;
  defaultTtlMs?: number; maxTtlMs?: number; random?: () => string;
};

export const DEFAULT_SHARE_TTL_MS = 7 * 24 * 60 * 60_000;
export const MAX_SHARE_TTL_MS = 30 * 24 * 60 * 60_000;

/** The requested TTL (or the default), which must be positive, capped at the max. */
function shareTtl(deps: ShareLinkDeps, requested: number | undefined): number {
  const rawTtl = requested ?? deps.defaultTtlMs ?? DEFAULT_SHARE_TTL_MS;
  if (!Number.isFinite(rawTtl) || rawTtl <= 0) throw new Error('ttlMs must be positive');
  return Math.min(rawTtl, deps.maxTtlMs ?? MAX_SHARE_TTL_MS);
}

/** Unset privacy fields default to an unlisted link that shows images and the household. */
function sharePrivacy(p: Partial<SharePrivacy> | undefined): SharePrivacy {
  return { visibility: p?.visibility ?? 'unlisted', hideImages: p?.hideImages ?? false, hideHousehold: p?.hideHousehold ?? false };
}

export async function createShareLink(
  deps: ShareLinkDeps,
  input: { ledgerId: string; playerId: string; privacy?: Partial<SharePrivacy>; ttlMs?: number },
): Promise<ShareLinkSummary> {
  const ledger = await deps.ledgers.getById(input.ledgerId);
  if (!ledger || ledger.playerId !== input.playerId) throw new Error('ledger not found');
  const ttlMs = shareTtl(deps, input.ttlMs);
  const privacy = sharePrivacy(input.privacy);
  const createdAt = deps.now();
  const expiresAt = createdAt + ttlMs;
  const token = (deps.random ?? (() => randomBytes(24).toString('base64url')))();
  await deps.links.insert({ token, ledgerId: ledger.id, playerId: input.playerId, privacy, expiresAt, revokedAt: null, createdAt });
  return { token, ledgerId: ledger.id, privacy, expiresAt: new Date(expiresAt).toISOString() };
}

export function revokeShareLink(deps: ShareLinkDeps, token: string, playerId: string): Promise<boolean> {
  return deps.links.revoke(token, playerId, deps.now());
}

function applyPrivacy(panel: LedgerPanel, privacy: SharePrivacy): LedgerPanel {
  const hideHouse = privacy.hideHousehold && panel.kind === 'house.won';
  return {
    ...panel,
    imageRef: privacy.hideImages ? null : panel.imageRef,
    headline: hideHouse ? 'Household milestone' : panel.headline,
    narration: hideHouse ? 'House standing updated.' : panel.narration,
  };
}

export async function resolveShareLink(deps: ShareLinkDeps, token: string): Promise<ResolveShareResult> {
  const rec = await deps.links.get(token);
  if (!rec) return { ok: false, reason: 'not_found' };
  if (rec.revokedAt !== null) return { ok: false, reason: 'revoked' };
  if (rec.expiresAt <= deps.now()) return { ok: false, reason: 'expired' };
  const ledger = await deps.ledgers.getById(rec.ledgerId);
  if (!ledger) return { ok: false, reason: 'not_found' };
  return {
    ok: true,
    visibility: rec.privacy.visibility,
    expiresAt: new Date(rec.expiresAt).toISOString(),
    ledger: { id: ledger.id, weekId: ledger.weekId, createdAt: ledger.createdAt, panels: ledger.panels.map((p) => applyPrivacy(p, rec.privacy)) },
  };
}
