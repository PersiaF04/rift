export const MIN_AGE = 13;

export type ConsentDoc = 'terms' | 'privacy';
export type PolicyVersions = { terms: string; privacy: string };
export type ConsentRecord = { playerId: string; region: string; termsVersion: string; privacyVersion: string; acceptedAt: string };
export type AgeGateResult = { allowed: true; age: number } | { allowed: false; reason: 'under_age' | 'invalid_birth_date' };
export type ConsentInput = { playerId: string; birthDate: string; region: string; termsVersion: string; privacyVersion: string };
export type RecordConsentResult =
  | { ok: true; record: ConsentRecord }
  | { ok: false; reason: 'under_age' | 'invalid_birth_date' | 'invalid_region' | 'stale_version' };
export type CheckConsentResult = { ok: boolean; needsConsent: ConsentDoc[]; record: ConsentRecord | null };

/** Port. SQL store uses INSERT ... ON CONFLICT (player_id, terms_version, privacy_version) DO NOTHING. */
export interface ConsentStore {
  record(rec: ConsentRecord): Promise<ConsentRecord>;
  latest(playerId: string): Promise<ConsentRecord | null>;
  history(playerId: string): Promise<ConsentRecord[]>;
}

export type ConsentDeps = { store: ConsentStore; now: () => Date; currentVersions: () => PolicyVersions };

function parseBirthDate(raw: string): [number, number, number] | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === mo && dt.getUTCDate() === d ? [y, mo, d] : null;
}

/** Pure UTC calendar age check; blocks players under 13 and invalid/future dates. */
export function checkAgeGate(birthDate: string, now: Date): AgeGateResult {
  const parsed = parseBirthDate(birthDate);
  if (!parsed) return { allowed: false, reason: 'invalid_birth_date' };
  const [y, mo, d] = parsed;
  const [ny, nmo, nd] = [now.getUTCFullYear(), now.getUTCMonth() + 1, now.getUTCDate()];
  if (y > ny || (y === ny && (mo > nmo || (mo === nmo && d > nd)))) return { allowed: false, reason: 'invalid_birth_date' };
  const age = ny - y - (nmo < mo || (nmo === mo && nd < d) ? 1 : 0);
  return age < MIN_AGE ? { allowed: false, reason: 'under_age' } : { allowed: true, age };
}

/** Normalizes and validates an ISO 3166-1 alpha-2 region code. */
export function normalizeRegion(raw: string): string | null {
  const code = raw.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) ? code : null;
}

export function createMemoryConsentStore(): ConsentStore {
  const byPlayer = new Map<string, ConsentRecord[]>();
  return {
    async record(rec) {
      const list = byPlayer.get(rec.playerId) ?? [];
      const existing = list.find((r) => r.termsVersion === rec.termsVersion && r.privacyVersion === rec.privacyVersion);
      if (existing) return { ...existing };
      const copy = { ...rec };
      list.push(copy);
      byPlayer.set(rec.playerId, list);
      return { ...copy };
    },
    async latest(playerId) {
      const list = byPlayer.get(playerId);
      return list && list.length > 0 ? { ...list[list.length - 1] } : null;
    },
    async history(playerId) {
      return (byPlayer.get(playerId) ?? []).map((r) => ({ ...r }));
    },
  };
}

export async function recordConsent(deps: ConsentDeps, input: ConsentInput): Promise<RecordConsentResult> {
  const now = deps.now();
  const gate = checkAgeGate(input.birthDate, now);
  if (!gate.allowed) return { ok: false, reason: gate.reason };
  const region = normalizeRegion(input.region);
  if (!region) return { ok: false, reason: 'invalid_region' };
  const cur = deps.currentVersions();
  if (!cur.terms || !cur.privacy || input.termsVersion !== cur.terms || input.privacyVersion !== cur.privacy) {
    return { ok: false, reason: 'stale_version' };
  }
  const record = await deps.store.record({
    playerId: input.playerId, region, termsVersion: input.termsVersion, privacyVersion: input.privacyVersion, acceptedAt: now.toISOString(),
  });
  return { ok: true, record };
}

export async function checkConsent(deps: ConsentDeps, playerId: string): Promise<CheckConsentResult> {
  const rec = await deps.store.latest(playerId);
  if (!rec) return { ok: false, needsConsent: ['terms', 'privacy'], record: null };
  const cur = deps.currentVersions();
  const needsConsent: ConsentDoc[] = [];
  if (rec.termsVersion !== cur.terms) needsConsent.push('terms');
  if (rec.privacyVersion !== cur.privacy) needsConsent.push('privacy');
  return { ok: needsConsent.length === 0, needsConsent, record: rec };
}
