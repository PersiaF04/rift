import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DATA_INVENTORY_SECTIONS, EXCLUDED_STORES, exportPlayerData } from '../../services/api/src/privacy/index.ts';

function readZip(bytes) {
  const buf = Buffer.from(bytes);
  const files = new Map();
  let off = 0;
  while (off + 4 <= buf.length && buf.readUInt32LE(off) === 0x04034b50) {
    const size = buf.readUInt32LE(off + 18);
    const nLen = buf.readUInt16LE(off + 26);
    const eLen = buf.readUInt16LE(off + 28);
    const name = buf.subarray(off + 30, off + 30 + nLen).toString('utf8');
    const start = off + 30 + nLen + eLen;
    files.set(name, buf.subarray(start, start + size));
    off = start + size;
  }
  assert.equal(buf.readUInt32LE(off), 0x02014b50, 'central directory follows local entries');
  return files;
}

const sampleRecords = () => ({
  account: { handle: 'persia', timezone: 'Europe/London', termsVersion: '2026-12', createdAt: new Date('2026-12-01T00:00:00Z'), sessionToken: 'secret-tok' },
  households: [{ id: 'h1', role: 'lead' }],
  quests: [{ id: 'q1', title: 'Clear sink', claimedBy: 'p1' }],
  proofs: [{ id: 'pr1', verdict: 'approved', appeals: [] }],
  progression: { rank: 'D', xp: 420, echoes: ['echo-1'] },
  subscriptions: [{ provider: 'stripe', status: 'active' }],
});

test('exports all data-inventory sections and owned images into a verifiable ZIP', async () => {
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const panel = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]);
  const res = await exportPlayerData({
    data: { read: async (id) => (id === 'p1' ? sampleRecords() : null) },
    media: { listOwned: async () => [
      { id: 'f1', ownerId: 'p1', kind: 'proof_frame', filename: 'sink.png', contentType: 'image/png', bytes: png },
      { id: 'l1', ownerId: 'p1', kind: 'ledger_panel', filename: 'week1.jpg', contentType: 'image/jpeg', bytes: panel },
    ] },
    now: () => new Date('2026-12-21T14:43:00.000Z'),
  }, 'p1');

  assert.equal(res.ok, true);
  assert.equal(res.contentType, 'application/zip');
  assert.equal(res.filename, 'rift-export-p1-2026-12-21.zip');
  const entries = readZip(res.bytes);
  const data = JSON.parse(entries.get('data.json').toString('utf8'));
  const manifest = JSON.parse(entries.get('manifest.json').toString('utf8'));
  for (const s of DATA_INVENTORY_SECTIONS) assert.ok(s in data, `missing section ${s}`);
  assert.equal(data.account.createdAt, '2026-12-01T00:00:00.000Z');
  assert.deepEqual(manifest.excludedStores, [...EXCLUDED_STORES]);
  assert.deepEqual(new Uint8Array(entries.get('images/proof_frame/f1-sink.png')), png);
  assert.deepEqual(new Uint8Array(entries.get('images/ledger_panel/l1-week1.jpg')), panel);
  for (const f of manifest.files) assert.equal(f.sha256, createHash('sha256').update(entries.get(f.path)).digest('hex'));
});

test('strips secret keys, drops other players media, and neutralises path traversal', async () => {
  const res = await exportPlayerData({
    data: { read: async () => sampleRecords() },
    media: { listOwned: async () => [
      { id: '../x', ownerId: 'p1', kind: 'proof_frame', filename: '../../etc/passwd', contentType: 'image/png', bytes: new Uint8Array([1]) },
      { id: 'other', ownerId: 'p2', kind: 'proof_frame', filename: 'leak.png', contentType: 'image/png', bytes: new Uint8Array([2]) },
    ] },
    now: () => new Date('2026-12-21T00:00:00.000Z'),
  }, 'p1');
  assert.equal(res.ok, true);
  const entries = readZip(res.bytes);
  assert.equal('sessionToken' in JSON.parse(entries.get('data.json').toString('utf8')).account, false);
  const paths = [...entries.keys()];
  assert.equal(paths.some((p) => p.includes('..') || p.includes('leak')), false);
  assert.ok(paths.includes('images/proof_frame/x-passwd'));
});

test('handles missing player, blank id, and empty media cleanly', async () => {
  const deps = { data: { read: async (id) => (id === 'p1' ? sampleRecords() : null) }, media: { listOwned: async () => [] }, now: () => new Date('2026-12-21T00:00:00.000Z') };
  assert.deepEqual(await exportPlayerData(deps, '   '), { ok: false, reason: 'invalid_player_id' });
  assert.deepEqual(await exportPlayerData(deps, 'missing'), { ok: false, reason: 'not_found' });
  const ok = await exportPlayerData(deps, 'p1');
  assert.equal(ok.ok, true);
  assert.deepEqual([...readZip(ok.bytes).keys()], ['manifest.json', 'data.json']);
});
