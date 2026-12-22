import { createHmac, timingSafeEqual } from 'node:crypto';

/** Bearer tokens: base64url({ sub, exp }) + '.' + HMAC-SHA256. The secret lives in the host's secret store. */
export interface SessionSigner { issue(playerId: string): string; verify(token: string): string | null }

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function createSessionSigner(secret: string, now: () => number, ttlMs = SESSION_TTL_MS): SessionSigner {
  if (secret.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters');
  const mac = (payload: string) => createHmac('sha256', secret).update(payload).digest('base64url');
  return {
    issue(playerId) {
      const payload = Buffer.from(JSON.stringify({ sub: playerId, exp: now() + ttlMs })).toString('base64url');
      return `${payload}.${mac(payload)}`;
    },
    verify(token) {
      const [payload, sig, extra] = token.split('.');
      if (!payload || !sig || extra !== undefined) return null;
      const want = Buffer.from(mac(payload));
      const got = Buffer.from(sig);
      if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
      try {
        const { sub, exp } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
        return typeof sub === 'string' && typeof exp === 'number' && exp > now() ? sub : null;
      } catch { return null; }
    },
  };
}
