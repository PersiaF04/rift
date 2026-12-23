import { X509Certificate, verify } from 'node:crypto';

/**
 * Verifies an App Store Server Notification (or signed transaction) JWS before anything parses its claims:
 * ES256 over header.payload with the leaf key, and an x5c chain leaf -> Apple intermediate -> a pinned root.
 * The root in the header is never trusted on its own; it must equal one of `roots` byte for byte.
 * Certificates are checked at `nowMs` (the current time, not the claimed signedDate), so a replayed
 * notification signed by a since-expired leaf fails. Revocation and pathLen are not checked here, and
 * replay dedupe on notificationUUID / signedDate belongs to the caller.
 */
export type AppleJwsFailure = 'malformed' | 'untrusted_chain' | 'expired_certificate' | 'bad_signature';
export type AppleJwsResult = { ok: true; payload: Record<string, unknown> } | { ok: false; reason: AppleJwsFailure };
export type AppleJwsOptions = { roots: readonly string[]; nowMs: number };

/** DER for OID 1.2.840.113635.100.6.11.1 (App Store receipt signing leaf) and .6.2.1 (Apple WWDR intermediate). */
const LEAF_OID = Buffer.from('060a2a864886f76364060b01', 'hex');
const INTERMEDIATE_OID = Buffer.from('060a2a864886f76364060201', 'hex');

const fail = (reason: AppleJwsFailure): AppleJwsResult => ({ ok: false, reason });
const b64url = (s: string) => Buffer.from(s, 'base64url');
const isB64url = (s: string) => /^[A-Za-z0-9_-]+$/.test(s);

function parseJson(buf: Buffer): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(buf.toString('utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch { return null; }
}

function parseCerts(x5c: unknown): X509Certificate[] | null {
  if (!Array.isArray(x5c) || x5c.length !== 3 || !x5c.every((c) => typeof c === 'string')) return null;
  try { return x5c.map((c: string) => new X509Certificate(Buffer.from(c, 'base64'))); } catch { return null; }
}

const validAt = (c: X509Certificate, nowMs: number) => Date.parse(c.validFrom) <= nowMs && nowMs <= Date.parse(c.validTo);
const signedBy = (child: X509Certificate, parent: X509Certificate) => child.checkIssued(parent) && child.verify(parent.publicKey);

type Decoded = { signingInput: string; payload: string; sig: Buffer; certs: [X509Certificate, X509Certificate, X509Certificate] };

function decode(jws: string): Decoded | null {
  const parts = typeof jws === 'string' ? jws.split('.') : [];
  if (parts.length !== 3 || !parts.every(isB64url)) return null;
  const [h, p, s] = parts as [string, string, string];
  const header = parseJson(b64url(h));
  const certs = header?.alg === 'ES256' ? parseCerts(header.x5c) : null;
  return certs ? { signingInput: `${h}.${p}`, payload: p, sig: b64url(s), certs: certs as Decoded['certs'] } : null;
}

function isPinned(root: X509Certificate, roots: readonly string[]): boolean {
  return roots.some((pem) => {
    try { return new X509Certificate(pem).raw.equals(root.raw); } catch { return false; }
  });
}

function chainFailure([leaf, inter, root]: Decoded['certs'], opts: AppleJwsOptions): AppleJwsFailure | null {
  const linked = isPinned(root, opts.roots) && signedBy(root, root) && signedBy(inter, root) && signedBy(leaf, inter);
  const apple = inter.ca && !leaf.ca && inter.raw.includes(INTERMEDIATE_OID) && leaf.raw.includes(LEAF_OID);
  if (!linked || !apple) return 'untrusted_chain';
  return [leaf, inter, root].every((c) => validAt(c, opts.nowMs)) ? null : 'expired_certificate';
}

export function verifyAppleJws(jws: string, opts: AppleJwsOptions): AppleJwsResult {
  const d = decode(jws);
  if (!d) return fail('malformed');
  const chain = chainFailure(d.certs, opts);
  if (chain) return fail(chain);
  const key = { key: d.certs[0].publicKey, dsaEncoding: 'ieee-p1363' as const };
  if (d.sig.length !== 64 || !verify('sha256', Buffer.from(d.signingInput), key, d.sig)) return fail('bad_signature');
  const payload = parseJson(b64url(d.payload));
  return payload ? { ok: true, payload } : fail('malformed');
}
