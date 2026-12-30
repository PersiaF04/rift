import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkersModule, pgJudgeDeps, PRUNE_EVERY_MS } from '../../services/workers/src/module.ts';
import { EXPIRY_SWEEP_LIMIT } from '../../services/api/src/modules/social/index.ts';
import { createMemoryJobQueue } from '../../services/workers/src/queue.ts';
import { freshDb, skip } from '../api/helper.mjs';

// Answers only the minute's housekeeping (nonce prune, duel expiry listing) with nothing to do.
const HOUSEKEEPING = ['DELETE FROM nonces', 'SELECT id FROM weekly_duels'];
const noDb = { query: async (sql) => { if (HOUSEKEEPING.some((q) => sql.startsWith(q))) return { rows: [], rowCount: 0 }; throw new Error('unused'); }, tx: async () => { throw new Error('unused'); } };
const job = (i, over = {}) => ({ id: `j${i}`, proofId: `p${i}`, taskType: 'chore', skipOnDevice: false, onDeviceScore: 0.95, ...over });

function fakes() {
  const { queue, rows } = createMemoryJobQueue({ now: () => 0, visibilityMs: 1000 });
  const delivered = [];
  const router = { async route() { return { kind: 'unavailable', reason: 'vendors_unavailable' }; } };
  const sink = { async deliver(m) { delivered.push(m); } };
  return { queue, rows, delivered, judge: { queue, router, sink } };
}

test('workers module: a tick drains the queue through the judge and acks delivered jobs', async () => {
  const f = fakes();
  await f.queue.enqueue(job(1));
  await f.queue.enqueue(job(2, { onDeviceScore: 0.1 }));
  const mod = createWorkersModule(noDb, {}, { judge: f.judge, intervalMs: 3_600_000, checkDb: async () => {} });
  try {
    await mod.tick();
    assert.deepEqual(f.delivered.map((m) => [m.proofId, m.approved, m.vendorId]), [['p1', true, 'on_device']]);
    assert.equal(f.rows.find((r) => r.job.id === 'j1').acked, true);
    assert.equal(f.rows.find((r) => r.job.id === 'j2').acked, false, 'vendor outage leaves the proof pending, never rejected');
  } finally { await mod.stop(); }
});

test('workers module: overlapping ticks share one drain, and stop waits for it then ignores later ticks', async () => {
  const f = fakes();
  let release, claims = 0;
  const gate = new Promise((r) => { release = r; });
  const queue = { ...f.queue, async claim() { claims++; await gate; return null; } };
  const mod = createWorkersModule(noDb, {}, { judge: { ...f.judge, queue }, intervalMs: 3_600_000, checkDb: async () => {} });
  const a = mod.tick(), b = mod.tick();
  assert.equal(a, b);
  const stopped = mod.stop();
  release();
  await stopped;
  await mod.tick();
  assert.equal(claims, 1);
});

test('workers module: a failed drain is reported and the next tick still runs', async () => {
  const f = fakes();
  const errors = [];
  let fail = true;
  const queue = { ...f.queue, async claim() { if (fail) { fail = false; throw new Error('db down'); } return f.queue.claim(); } };
  await f.queue.enqueue(job(1));
  const mod = createWorkersModule(noDb, {}, { judge: { ...f.judge, queue }, intervalMs: 3_600_000, checkDb: async () => {}, onError: (e) => errors.push(e.message) });
  try {
    await mod.tick();
    assert.deepEqual(errors, ['db down']);
    await mod.tick();
    assert.equal(f.delivered.length, 1);
  } finally { await mod.stop(); }
});

async function seedProof(db, id, score) {
  await db.query(`INSERT INTO proofs (id, player_id, rift_id, task_type, effort, idempotency_key, on_device_score) VALUES ($1,'pl1','r1','chore',2,$1,$2)`, [id, score]);
  await db.query('INSERT INTO jobs (id, proof_id) VALUES ($1, $1)', [id]);
}

test('pg workers: approved pays XP once with a proof.verdict outbox row; rejected pays none; replay miss stays pending', { skip }, async (t) => {
  const { db, done } = await freshDb(); t.after(done);
  for (const [id, score] of [['p1', 0.95], ['p2', 0.1], ['p3', 0.95]]) await seedProof(db, id, score);
  const deps = pgJudgeDeps(db, {});
  await deps.sink.deliver({ messageId: 'p3:verdict', proofId: 'p3', approved: false, confidence: 0.9, vendorId: 'replay-vision' });
  const mod = createWorkersModule(db, {}, { judge: deps, intervalMs: 3_600_000, checkDb: async () => {} });
  try { await mod.tick(); } finally { await mod.stop(); }
  await deps.sink.deliver({ messageId: 'p1:verdict', proofId: 'p1', approved: true, confidence: 1, vendorId: 'on_device' });
  const status = Object.fromEntries((await db.query('SELECT id, status FROM proofs')).rows.map((r) => [r.id, r.status]));
  assert.deepEqual(status, { p1: 'approved', p2: 'pending_verification', p3: 'rejected' });
  assert.deepEqual((await db.query('SELECT proof_id, player_id, xp, source FROM xp_grants')).rows, [{ proof_id: 'p1', player_id: 'pl1', xp: 25, source: 'verdict' }]);
  const outbox = (await db.query(`SELECT payload FROM outbox WHERE topic = 'proof.verdict' ORDER BY pos`)).rows.map((r) => [r.payload.proofId, r.payload.xpAwarded]);
  assert.deepEqual(outbox, [['p3', 0], ['p1', 25]], 'redelivery of p1 writes nothing new');
});

test('workers module: checkReady fails after 3 consecutive failed drains and recovers on a good drain', async () => {
  const f = fakes();
  let fail = true;
  const queue = { ...f.queue, async claim() { if (fail) throw new Error('db down'); return null; } };
  const mod = createWorkersModule(noDb, {}, { judge: { ...f.judge, queue }, intervalMs: 3_600_000, checkDb: async () => {}, onError: () => {} });
  try {
    for (let i = 0; i < 2; i++) { await mod.tick(); await mod.checkReady(); }
    await mod.tick();
    await assert.rejects(mod.checkReady(), /3 drains failed/);
    fail = false;
    await mod.tick();
    await mod.checkReady();
  } finally { await mod.stop(); }
});

test('workers module: a drain prunes expired nonces at most once a minute', async () => {
  const f = fakes();
  let t = 0, prunes = 0;
  const mod = createWorkersModule(noDb, {}, { judge: f.judge, intervalMs: 3_600_000, checkDb: async () => {}, now: () => t, prune: async () => ++prunes });
  try {
    await mod.tick();
    t = PRUNE_EVERY_MS - 1;
    await mod.tick();
    assert.equal(prunes, 1);
    t = PRUNE_EVERY_MS;
    await mod.tick();
    assert.equal(prunes, 2);
  } finally { await mod.stop(); }
});

test('workers module: a drain runs the duel expiry sweep with the prune, at most once a minute', async () => {
  const f = fakes();
  let t = 0;
  const ran = [];
  const mod = createWorkersModule(noDb, {}, { judge: f.judge, intervalMs: 3_600_000, checkDb: async () => {}, now: () => t,
    prune: async () => ran.push(`prune@${t}`), expire: async () => ran.push(`expire@${t}`) });
  try {
    await mod.tick();
    t = PRUNE_EVERY_MS - 1;
    await mod.tick();
    t = PRUNE_EVERY_MS;
    await mod.tick();
    assert.deepEqual(ran, ['prune@0', 'expire@0', `prune@${PRUNE_EVERY_MS}`, `expire@${PRUNE_EVERY_MS}`]);
  } finally { await mod.stop(); }
});

test('workers module: a full expiry batch is followed at once by the next, until one comes back short', async () => {
  const batches = [EXPIRY_SWEEP_LIMIT, EXPIRY_SWEEP_LIMIT, 3, EXPIRY_SWEEP_LIMIT];
  const mod = createWorkersModule(noDb, {}, { judge: fakes().judge, intervalMs: 3_600_000, checkDb: async () => {}, now: () => 0,
    prune: async () => 0, expire: async () => batches.shift() });
  try {
    await mod.tick();
    assert.deepEqual(batches, [EXPIRY_SWEEP_LIMIT], 'three batches in one minute, the fourth waits for the next');
  } finally { await mod.stop(); }
});

test('workers module: housekeeping failing three minutes running makes it unready despite good drains between', async () => {
  let t = 0, broken = true;
  const mod = createWorkersModule(noDb, {}, { judge: fakes().judge, intervalMs: 3_600_000, checkDb: async () => {}, now: () => t, onError: () => {},
    prune: async () => 0, expire: async () => { if (broken) throw new Error('db down'); return 0; } });
  try {
    for (let minute = 0; minute < 3; minute++) {
      t = minute * PRUNE_EVERY_MS;
      await mod.tick();
      t += 1;
      await mod.tick(); // a drain inside the minute skips housekeeping and succeeds
    }
    await assert.rejects(mod.checkReady(), /last 3 housekeeping runs failed/);
    broken = false;
    t = 3 * PRUNE_EVERY_MS;
    await mod.tick();
    await mod.checkReady();
  } finally { await mod.stop(); }
});

test('workers module: the default sweep expires a lapsed duel challenge on Postgres and keeps a fresh one', { skip }, async () => {
  const { db, done } = await freshDb();
  const DAY = 86_400_000, MON = Date.UTC(2026, 11, 14);
  const mod = createWorkersModule(db, {}, { judge: fakes().judge, intervalMs: 3_600_000, checkDb: async () => {}, now: () => MON + DAY });
  try {
    await db.query(`INSERT INTO weekly_duels (id, week_key, challenger_id, opponent_id, ends_at, status, idempotency_key, created_at)
      VALUES ('lapsed', '2026-W51', 'p1', 'p2', $1, 'pending', 'k1', $2), ('fresh', '2026-W51', 'p3', 'p4', $1, 'pending', 'k2', $3)`,
    [new Date(MON + 7 * DAY), new Date(MON), new Date(MON + 1)]);
    await mod.tick();
    assert.deepEqual((await db.query('SELECT id, status FROM weekly_duels ORDER BY id')).rows,
      [{ id: 'fresh', status: 'pending' }, { id: 'lapsed', status: 'expired' }]);
  } finally { await mod.stop(); await done(); }
});

test('workers module: the default prune deletes expired nonces on Postgres and keeps live ones', { skip }, async () => {
  const { db, done } = await freshDb();
  const f = fakes();
  const mod = createWorkersModule(db, {}, { judge: f.judge, intervalMs: 3_600_000, checkDb: async () => {}, now: () => 10_000 });
  try {
    await db.query("INSERT INTO nonces (value, player_id, rift_id, expires_at) VALUES ('old', 'p', 'r', to_timestamp(5)), ('live', 'p', 'r', to_timestamp(60))");
    await mod.tick();
    assert.deepEqual((await db.query('SELECT value FROM nonces')).rows.map((r) => r.value), ['live']);
  } finally { await mod.stop(); await done(); }
});
