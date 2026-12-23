import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createPrivateKey, sign } from 'node:crypto';
import { verifyAppleJws } from '../../services/api/src/billing/index.ts';

// A throwaway P-256 chain shaped like Apple's: root CA -> intermediate CA (WWDR OID) -> leaf (receipt-signing OID).
const dir = mkdtempSync(join(tmpdir(), 'apple-jws-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));
const ssl = (...args) => execFileSync('openssl', args, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] });
writeFileSync(join(dir, 'ext.cnf'), [
  '[ca]', 'basicConstraints=critical,CA:TRUE', '1.2.840.113635.100.6.2.1=ASN1:NULL',
  '[leaf]', 'basicConstraints=critical,CA:FALSE', '1.2.840.113635.100.6.11.1=ASN1:NULL',
  '[plainleaf]', 'basicConstraints=critical,CA:FALSE',
  '[plainca]', 'basicConstraints=critical,CA:TRUE',
  '[noncainter]', 'basicConstraints=critical,CA:FALSE', '1.2.840.113635.100.6.2.1=ASN1:NULL',
  '[caleaf]', 'basicConstraints=critical,CA:TRUE', '1.2.840.113635.100.6.11.1=ASN1:NULL',
].join('\n'));
// Roots are P-384 like Apple Root CA - G3; intermediates and leaves are P-256 (ES256).
function makeCa(name) {
  ssl('ecparam', '-name', 'secp384r1', '-genkey', '-noout', '-out', `${name}.key`);
  ssl('req', '-x509', '-new', '-key', `${name}.key`, '-subj', `/CN=${name}`, '-days', '3650', '-out', `${name}.pem`);
}
function issue(name, ca, section) {
  ssl('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', `${name}.key`);
  ssl('req', '-new', '-key', `${name}.key`, '-subj', `/CN=${name}`, '-out', `${name}.csr`);
  ssl('x509', '-req', '-in', `${name}.csr`, '-CA', `${ca}.pem`, '-CAkey', `${ca}.key`, '-CAcreateserial',
    '-days', '365', '-extfile', 'ext.cnf', '-extensions', section, '-out', `${name}.pem`);
}
makeCa('root'); makeCa('rogue');
issue('inter', 'root', 'ca'); issue('leaf', 'inter', 'leaf'); issue('plain', 'inter', 'plainleaf');
issue('rogueinter', 'rogue', 'ca'); issue('rogueleaf', 'rogueinter', 'leaf');
issue('selfleaf', 'rogue', 'leaf'); issue('plaininter', 'root', 'plainca'); issue('caleafc', 'inter', 'caleaf');
issue('underplain', 'plaininter', 'leaf'); issue('noncainterc', 'root', 'noncainter');
issue('undernonca', 'noncainterc', 'leaf');

const pem = (n) => readFileSync(join(dir, `${n}.pem`), 'utf8');
const der = (n) => pem(n).replace(/-----[^-]+-----|\s/g, '');
const ROOTS = [pem('root')];
const NOW = Date.now();
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

function jws(payload, { chain = ['leaf', 'inter', 'root'], key = 'leaf', alg = 'ES256' } = {}) {
  const head = `${b64({ alg, x5c: chain.map(der) })}.${b64(payload)}`;
  const k = createPrivateKey(readFileSync(join(dir, `${key}.key`)));
  return `${head}.${sign('sha256', Buffer.from(head), { key: k, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
}
const PAYLOAD = { notificationType: 'DID_RENEW', notificationUUID: 'n-1', signedDate: NOW };

test('a JWS signed by an Apple-shaped chain to the pinned root verifies and returns its claims', () => {
  assert.deepEqual(verifyAppleJws(jws(PAYLOAD), { roots: ROOTS, nowMs: NOW }), { ok: true, payload: PAYLOAD });
});

test('a forged chain to an unpinned root is rejected even when self-consistent', () => {
  const forged = jws(PAYLOAD, { chain: ['rogueleaf', 'rogueinter', 'rogue'], key: 'rogueleaf' });
  assert.deepEqual(verifyAppleJws(forged, { roots: ROOTS, nowMs: NOW }), { ok: false, reason: 'untrusted_chain' });
  const swappedRoot = jws(PAYLOAD, { chain: ['rogueleaf', 'rogueinter', 'root'], key: 'rogueleaf' });
  assert.equal(verifyAppleJws(swappedRoot, { roots: ROOTS, nowMs: NOW }).reason, 'untrusted_chain');
});

test('each chain link is checked: a leaf not issued by the intermediate, or an intermediate not issued by the root', () => {
  // Reuses the real intermediate and root with an attacker-held leaf; only the leaf->intermediate check stops it.
  const leafNotIssued = jws(PAYLOAD, { chain: ['selfleaf', 'inter', 'root'], key: 'selfleaf' });
  assert.deepEqual(verifyAppleJws(leafNotIssued, { roots: ROOTS, nowMs: NOW }), { ok: false, reason: 'untrusted_chain' });
  const interNotIssued = jws(PAYLOAD, { chain: ['leaf', 'rogueinter', 'root'] });
  assert.deepEqual(verifyAppleJws(interNotIssued, { roots: ROOTS, nowMs: NOW }), { ok: false, reason: 'untrusted_chain' });
});

test('Apple OIDs and CA flags are required: plain leaf, intermediate without the WWDR OID or CA flag, CA leaf', () => {
  const cases = [['plain', 'inter'], ['underplain', 'plaininter'], ['undernonca', 'noncainterc'], ['caleafc', 'inter']];
  for (const [leaf, inter] of cases) {
    const r = verifyAppleJws(jws(PAYLOAD, { chain: [leaf, inter, 'root'], key: leaf }), { roots: ROOTS, nowMs: NOW });
    assert.deepEqual(r, { ok: false, reason: 'untrusted_chain' }, leaf);
  }
});

test('an expired or not-yet-valid certificate is rejected', () => {
  const token = jws(PAYLOAD);
  assert.equal(verifyAppleJws(token, { roots: ROOTS, nowMs: NOW + 400 * 86_400_000 }).reason, 'expired_certificate');
  assert.equal(verifyAppleJws(token, { roots: ROOTS, nowMs: NOW - 86_400_000 }).reason, 'expired_certificate');
});

test('a tampered payload or a signature from another key fails the signature check', () => {
  const [h, , s] = jws(PAYLOAD).split('.');
  const tampered = `${h}.${b64({ ...PAYLOAD, notificationType: 'REFUND' })}.${s}`;
  assert.deepEqual(verifyAppleJws(tampered, { roots: ROOTS, nowMs: NOW }), { ok: false, reason: 'bad_signature' });
  assert.equal(verifyAppleJws(jws(PAYLOAD, { key: 'inter' }), { roots: ROOTS, nowMs: NOW }).reason, 'bad_signature');
});

test('malformed tokens, other algorithms and short chains are rejected before any claim is read', () => {
  for (const bad of ['', 'a.b', 'a.b.c.d', 'x.y.z', jws(PAYLOAD, { alg: 'none' }), jws(PAYLOAD, { chain: ['leaf', 'inter'] })]) {
    assert.deepEqual(verifyAppleJws(bad, { roots: ROOTS, nowMs: NOW }), { ok: false, reason: 'malformed' }, bad.slice(0, 20));
  }
});
