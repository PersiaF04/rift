import test from 'node:test';
import assert from 'node:assert/strict';
import { checkAntiAbuse, createMemoryAntiAbuseStore, dhash64, hammingDistance } from '../../services/workers/src/anti-abuse.ts';

function synthImage(seed, width = 36, height = 32) {
  let s = (seed * 2654435761) >>> 0;
  const next = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) & 0xff);
  const blocks = Array.from({ length: 72 }, () => next()), pixels = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) pixels[y * width + x] = blocks[Math.floor((y * 8) / height) * 9 + Math.floor((x * 9) / width)];
  return { width, height, pixels };
}

function perturb(img, { brightness = 0, noiseAmp = 0, scale = 1 } = {}) {
  const w = Math.max(9, Math.round(img.width * scale)), h = Math.max(8, Math.round(img.height * scale));
  const pixels = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(img.height - 1, Math.floor((y * img.height) / h));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(img.width - 1, Math.floor((x * img.width) / w));
      const jitter = noiseAmp ? ((x * 31 + y * 17) % (noiseAmp * 2 + 1)) - noiseAmp : 0;
      pixels[y * w + x] = Math.max(0, Math.min(255, img.pixels[sy * img.width + sx] + brightness + jitter));
    }
  }
  return { width: w, height: h, pixels };
}

const T0 = 1_700_000_000_000;
const mkProof = (id, a, b, over = {}) => ({
  proofId: `p-${id}`, playerId: 'player-1', nonce: `n-${id}`,
  nonceIssuedAtMs: T0, nonceExpiresAtMs: T0 + 300_000, submittedAtMs: T0 + 120_000,
  beforeImage: synthImage(a), afterImage: synthImage(b), beforeExifAtMs: T0 + 10_000, afterExifAtMs: T0 + 90_000, ...over,
});

test('dhash64 survives resize, brightness and noise; rejects invalid dimensions', () => {
  const base = synthImage(42), h = dhash64(base);
  assert.ok(hammingDistance(h, dhash64(perturb(base, { brightness: 18 }))) <= 4);
  assert.ok(hammingDistance(h, dhash64(perturb(base, { scale: 0.8, noiseAmp: 3 }))) <= 6);
  assert.throws(() => dhash64({ width: 1, height: 8, pixels: new Uint8Array(8) }), RangeError);
});

test('all fixture attacks are caught and blocked before XP', async () => {
  const store = createMemoryAntiAbuseStore();
  assert.equal((await checkAntiAbuse(mkProof('clean', 1, 2), store)).allowXp, true);
  const attacks = [
    ['exact duplicate', mkProof('a1', 10, 2), ['duplicate_image']],
    ['resized/brightened duplicate', mkProof('a2', 11, 12, { afterImage: perturb(synthImage(2), { brightness: 15, scale: 0.8, noiseAmp: 2 }) }), ['duplicate_image']],
    ['same before and after', mkProof('a3', 13, 13), ['duplicate_image']],
    ['replayed nonce', mkProof('a4', 14, 15, { nonce: 'n-clean' }), ['nonce_reuse']],
    ['backdated EXIF', mkProof('a5', 16, 17, { beforeExifAtMs: T0 - 120_000 }), ['time_mismatch']],
    ['future EXIF', mkProof('a6', 18, 19, { afterExifAtMs: T0 + 250_000 }), ['time_mismatch']],
    ['inverted before/after EXIF', mkProof('a7', 20, 21, { beforeExifAtMs: T0 + 80_000, afterExifAtMs: T0 + 40_000 }), ['time_mismatch']],
    ['expired nonce at submit', mkProof('a8', 22, 23, { submittedAtMs: T0 + 301_000 }), ['time_mismatch']],
    ['compound attack', mkProof('a9', 1, 2, { nonce: 'n-clean', beforeExifAtMs: T0 - 500_000 }), ['nonce_reuse', 'duplicate_image', 'time_mismatch']],
  ];
  for (const [label, proof, expected] of attacks) {
    const res = await checkAntiAbuse(proof, store);
    assert.equal(res.allowXp, false, label);
    assert.deepEqual(res.flags, expected, label);
  }
});

test('idempotent redelivery passes; concurrent nonce reuse allows only one winner', async () => {
  const store = createMemoryAntiAbuseStore(), p = mkProof('idem', 30, 31);
  assert.equal((await checkAntiAbuse(p, store)).allowXp, true);
  assert.equal((await checkAntiAbuse(p, store)).allowXp, true);
  const race = await Promise.all([1, 2, 3, 4].map((i) => checkAntiAbuse(mkProof(`r-${i}`, 40 + i * 2, 41 + i * 2, { nonce: 'shared' }), store)));
  assert.equal(race.filter((r) => r.allowXp).length, 1);
  assert.equal(race.filter((r) => r.flags.includes('nonce_reuse')).length, 3);
});

test('false positives on clean fixtures stay under 1%', async () => {
  const store = createMemoryAntiAbuseStore(), total = 120;
  let fp = 0;
  for (let i = 0; i < total; i++) {
    const skew = ((i % 5) - 2) * 15_000;
    const res = await checkAntiAbuse(mkProof(`ok-${i}`, 1000 + i * 2, 1001 + i * 2, { beforeExifAtMs: T0 + 10_000 + skew, afterExifAtMs: T0 + 80_000 + skew }), store);
    if (!res.allowXp) fp++;
  }
  assert.ok(fp / total < 0.01, `false positive rate ${fp}/${total} >= 1%`);
});

test('dhash64 is pinned for whole and fractional grid boxes', () => {
  const img = (w, h) => { const p = new Uint8Array(w * h); for (let i = 0; i < p.length; i++) p[i] = (i * 37 + (i % w) * 11) % 256; return { width: w, height: h, pixels: p }; };
  const hex = ([w, h]) => dhash64(img(w, h)).toString(16);
  assert.deepEqual([[9, 8], [13, 7], [40, 30], [2, 1]].map(hex), ['410218408214208', '139199cdcc6c2622', '4c9b66cdb366d932', '0']);
});
