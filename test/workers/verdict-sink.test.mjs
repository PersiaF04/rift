import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_VERDICT_REASON, createPgVerdictSink, storedReason } from '../../services/workers/src/verdict-sink.ts';
import { freshDb, skip } from '../api/helper.mjs';

const msg = (over = {}) => ({ messageId: 'm1', proofId: 'p1', approved: false, confidence: 0.9, vendorId: 'v1', reason: 'The after photo shows a different desk.', ...over });

test('a rejection keeps the vendor reason, trimmed', () => {
  assert.equal(storedReason(msg({ reason: '  The sink is still full.\n' })), 'The sink is still full.');
});

test('an approval, a missing reason and a blank one store nothing', () => {
  assert.equal(storedReason(msg({ approved: true })), null);
  assert.equal(storedReason(msg({ reason: undefined })), null);
  assert.equal(storedReason(msg({ reason: '   ' })), null);
});

test('a long reason is cut to the contract cap in characters, never mid surrogate pair', () => {
  assert.equal(MAX_VERDICT_REASON, 280);
  assert.equal(storedReason(msg({ reason: 'x'.repeat(400) })), 'x'.repeat(280));
  const cut = storedReason(msg({ reason: '🧹'.repeat(300) }));
  assert.equal(Array.from(cut).length, 280);
  assert.equal(cut, '🧹'.repeat(280));
});

async function seeded(t) {
  const { db, done } = await freshDb(); t.after(done);
  await db.query(`INSERT INTO proofs (id, player_id, rift_id, task_type, effort, idempotency_key) VALUES ('p1','pl','r','chore',2,'k1')`);
  const row = async () => (await db.query(`SELECT status, verdict_reason FROM proofs WHERE id = 'p1'`)).rows[0];
  return { db, row, sink: createPgVerdictSink(db, () => 1_700_000_000_000) };
}

test('postgres: a rejection stores its reason and pays nothing', { skip }, async (t) => {
  const { db, row, sink } = await seeded(t);
  await sink.deliver(msg());
  assert.deepEqual(await row(), { status: 'rejected', verdict_reason: 'The after photo shows a different desk.' });
  assert.equal((await db.query('SELECT 1 FROM xp_grants')).rows.length, 0);
});

test('postgres: an approval stores no reason and pays once', { skip }, async (t) => {
  const { db, row, sink } = await seeded(t);
  await sink.deliver(msg({ approved: true, reason: 'Looks clean.' }));
  assert.deepEqual(await row(), { status: 'approved', verdict_reason: null });
  assert.equal((await db.query('SELECT 1 FROM xp_grants')).rows.length, 1);
});

test('postgres: a redelivered verdict keeps the first decision and its reason', { skip }, async (t) => {
  const { row, sink } = await seeded(t);
  await sink.deliver(msg());
  await sink.deliver(msg({ messageId: 'm2', reason: 'A second, later reason.' }));
  assert.deepEqual(await row(), { status: 'rejected', verdict_reason: 'The after photo shows a different desk.' });
});

test('postgres: the column refuses a reason over the cap or an empty one', { skip }, async (t) => {
  const { db } = await seeded(t);
  for (const bad of ['x'.repeat(281), '']) {
    await assert.rejects(db.query(`UPDATE proofs SET verdict_reason = $1 WHERE id = 'p1'`, [bad]), /check constraint/);
  }
});
