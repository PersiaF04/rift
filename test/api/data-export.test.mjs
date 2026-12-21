import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { inflateRawSync } from 'node:zlib';
import { EXPORT_INVENTORY, createExportHandler, exportPlayerData } from '../../services/api/src/privacy/index.ts';

function readZip(buf) {
  const files = new Map();
  for (let off = 0; off + 4 <= buf.length && buf.readUInt32LE(off) === 0x04034b50; ) {
    const method = buf.readUInt16LE(off + 8), comp = buf.readUInt32LE(off + 18);
    const nLen = buf.readUInt16LE(off + 26), eLen = buf.readUInt16LE(off + 28);
    const name = buf.subarray(off + 30, off + 30 + nLen).toString('utf8');
    const body = buf.subarray(off + 30 + nLen + eLen, off + 30 + nLen + eLen + comp);
    files.set(name, method === 8 ? inflateRawSync(body) : body);
    off += 30 + nLen + eLen + comp;
  }
  return files;
}

const snapshot = (id) => ({
  account: { id, handle: 'aria', authSubject: 'sub_1', passkeyPublicKeyIds: ['pk_1'], ageGateVersion: '1', termsVersion: '2026-12', timezone: 'Europe/London', createdAt: '2026-12-01T00:00:00.000Z' },
  households: [{ id: 'h1', role: 'lead' }],
  quests: [{ id: 'q1', kind: 'chore', claimedBy: id }],
  proofs: [{ id: 'pr1', verdict: 'approved', appeals: [] }],
  progression: [{ rank: 'D', xp: 420, echoes: ['early-bird'] }],
  subscriptions: [{ provider: 'stripe', status: 'active', entitlement: 'pro' }],
});

const mkDeps = () => {
  const media = [
    { id: 'img-1', playerId: 'p1', kind: 'proof_frame', contentType: 'image/jpeg', createdAt: '2026-12-10T00:00:00Z', bytes: Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]) },
    { id: 'panel-1', playerId: 'p1', kind: 'ledger_panel', contentType: 'image/png', createdAt: '2026-12-14T00:00:00Z', bytes: Uint8Array.from([0x89, 0x50, 0x4e, 0x47]) },
    { id: 'other-1', playerId: 'p2', kind: 'proof_frame', contentType: 'image/jpeg', createdAt: '2026-12-14T00:00:00Z', bytes: Uint8Array.from([1, 2, 3]) },
  ];
  return {
    data: { async loadPlayerData(id) { return id === 'p1' ? snapshot('p1') : null; } },
    media: { async listPlayerMedia(id) { return media.filter((m) => m.playerId === id); } },
    clock: () => new Date('2026-12-21T12:00:00.000Z'),
  };
};

test('export bundles all data-inventory JSON domains, kept images, and verified manifest', async () => {
  const res = await exportPlayerData(mkDeps(), 'p1');
  assert.ok(res);
  assert.equal(res.filename, 'rift-export-p1-2026-12-21.zip');
  const entries = readZip(res.archive);
  assert.deepEqual([...entries.keys()].sort(), [
    'data.json', 'manifest.json', 'media/ledger_panel/panel-1.png', 'media/proof_frame/img-1.jpg',
  ]);
  const data = JSON.parse(entries.get('data.json').toString('utf8'));
  assert.deepEqual(data.account.passkeyPublicKeyIds, ['pk_1']);
  assert.deepEqual([data.households.length, data.quests.length, data.proofs.length], [1, 1, 1]);
  assert.equal(data.progression[0].rank, 'D');
  assert.equal(data.subscriptions[0].entitlement, 'pro');
  const manifest = JSON.parse(entries.get('manifest.json').toString('utf8'));
  assert.deepEqual(manifest.inventory, EXPORT_INVENTORY);
  assert.equal(manifest.files.find((f) => f.path === 'media/proof_frame/img-1.jpg').createdAt, '2026-12-10T00:00:00Z');
  for (const f of manifest.files) {
    assert.equal(createHash('sha256').update(entries.get(f.path)).digest('hex'), f.sha256);
  }
});

test('enforces player ownership on snapshot and media, and returns null for unknown player', async () => {
  const badMedia = { ...mkDeps(), media: { async listPlayerMedia() { return [{ id: 'x', playerId: 'p2', kind: 'proof_frame', contentType: 'image/jpeg', createdAt: '', bytes: new Uint8Array([1]) }]; } } };
  await assert.rejects(() => exportPlayerData(badMedia, 'p1'), /ownership mismatch/);
  const badAccount = { ...mkDeps(), data: { async loadPlayerData() { return snapshot('p2'); } } };
  await assert.rejects(() => exportPlayerData(badAccount, 'p1'), /ownership mismatch/);
  assert.equal(await exportPlayerData(mkDeps(), 'missing'), null);
});

test('HTTP export handler enforces auth, method, 404, 500 on failure, and streams downloadable ZIP headers', async () => {
  const auth = async (req) => {
    if (req.headers['x-boom']) throw new Error('secret db failure');
    return req.headers['x-player']?.toString() ?? null;
  };
  const server = createServer(createExportHandler(mkDeps(), auth));
  await new Promise((r) => server.listen(0, r));
  const url = `http://127.0.0.1:${server.address().port}/v1/account/export`;
  try {
    assert.equal((await fetch(url, { method: 'POST' })).status, 405);
    assert.equal((await fetch(url)).status, 401);
    assert.equal((await fetch(url, { headers: { 'x-player': 'nobody' } })).status, 404);
    const err = await fetch(url, { headers: { 'x-boom': '1' } });
    assert.equal(err.status, 500);
    assert.ok(!(await err.text()).includes('secret'));
    const ok = await fetch(url, { headers: { 'x-player': 'p1' } });
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get('content-type'), 'application/zip');
    assert.match(ok.headers.get('content-disposition'), /attachment; filename="rift-export-p1-2026-12-21\.zip"/);
    assert.equal(ok.headers.get('cache-control'), 'no-store');
    assert.equal(ok.headers.get('x-content-type-options'), 'nosniff');
    const files = readZip(Buffer.from(await ok.arrayBuffer()));
    assert.ok(files.has('data.json') && files.has('media/proof_frame/img-1.jpg'));
  } finally {
    await new Promise((r) => server.close(r));
  }
});
