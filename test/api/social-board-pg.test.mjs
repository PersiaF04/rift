import test from 'node:test';
import assert from 'node:assert/strict';
import { createPgSocialReader } from '../../services/api/src/modules/social/index.ts';
import { freshDb, skip } from './helper.mjs';

const NOW = Date.parse('2026-12-02T15:00:00.000Z'); // Wednesday; the ISO week runs Mon 11-30 .. Mon 12-07
const HOME = '00000000-0000-4000-8000-000000000001', OLD = '00000000-0000-4000-8000-000000000002';

async function withDb(fn) {
  const { db, done } = await freshDb();
  try {
    // Everyone but jo has claimed their account: only claimed players sit on another player's board.
    for (const id of ['me', 'ali', 'sam', 'kit', 'bo', 'jo']) await db.query('INSERT INTO players (id, status, created_at) VALUES ($1, $2, now())', [id, id === 'jo' ? 'anonymous' : 'claimed']);
    for (const id of ['me', 'ali', 'sam', 'kit', 'bo']) {
      await db.query("INSERT INTO player_profiles (player_id, handle, timezone, energy_pattern, updated_at) VALUES ($1, $2, 'UTC', 'evening', now())", [id, `${id}_h`]);
    }
    await fn(db, createPgSocialReader(db));
  } finally { await done(); }
}
const friend = (db, a, b, status, privacyAToB, privacyBToA) => db.query(
  `INSERT INTO friendships (player_a, player_b, status, requester_id, idempotency_key, privacy_a_to_b, privacy_b_to_a, created_at)
   VALUES ($1, $2, $3, $1, $1 || $2, $4, $5, now())`, [a, b, status, privacyAToB, privacyBToA]);
const grant = (db, proofId, player, xp, at) => db.query(
  "INSERT INTO xp_grants (proof_id, player_id, xp, source, granted_at) VALUES ($1, $2, $3, 'verdict', $4)", [proofId, player, xp, at]);

test('postgres: an unknown player reads null; a lone one is just themselves, rank E and no XP', { skip }, () => withDb(async (_db, reader) => {
  assert.equal(await reader.read('ghost', NOW), null);
  assert.deepEqual(await reader.read('jo', NOW), { me: { id: 'jo', handle: '', name: '', rank: 'E', weeklyXp: 0, clears: 0, lastAwardAt: null }, friends: [], housemates: null });
}));

test('postgres: accepted, unblocked friends with the privacy they chose toward me, and this ISO week\'s XP only', { skip }, () => withDb(async (db, reader) => {
  await friend(db, 'ali', 'me', 'accepted', 'minimal', 'full'); // ali -> me: minimal
  await friend(db, 'me', 'sam', 'accepted', 'full', 'summary'); // sam -> me: summary
  await friend(db, 'kit', 'me', 'pending', 'full', 'full');
  await friend(db, 'bo', 'me', 'accepted', 'full', 'full');
  await db.query("INSERT INTO player_blocks (blocker_id, blocked_id, created_at) VALUES ('bo', 'me', now())");
  await grant(db, 'g1', 'sam', 50, '2026-11-30T00:00:00Z');
  await grant(db, 'g2', 'sam', 30, '2026-12-06T23:59:59Z');
  await grant(db, 'g3', 'sam', 99, '2026-11-29T23:59:59Z'); // last week
  await grant(db, 'g4', 'me', 20, '2026-12-01T09:00:00Z');
  await db.query(`INSERT INTO rank_trials (id, player_id, from_rank, target_rank, status, start_key, started_at, expires_at, passed_at)
    VALUES ('t1', 'sam', 'E', 'D', 'passed', 't1', now(), now(), now())`);
  const snap = await reader.read('me', NOW);
  assert.deepEqual(snap.me, { id: 'me', handle: 'me_h', name: 'me_h', rank: 'E', weeklyXp: 20, clears: 1, lastAwardAt: Date.parse('2026-12-01T09:00:00Z') });
  assert.deepEqual(snap.friends, [
    { id: 'ali', handle: 'ali_h', name: 'ali_h', rank: 'E', weeklyXp: 0, clears: 0, lastAwardAt: null, theirPrivacy: 'minimal' },
    { id: 'sam', handle: 'sam_h', name: 'sam_h', rank: 'D', weeklyXp: 80, clears: 2, lastAwardAt: Date.parse('2026-12-06T23:59:59Z'), theirPrivacy: 'summary' },
  ]);
}));

test('postgres: housemates come from my newest open household, not a closed or older one', { skip }, () => withDb(async (db, reader) => {
  await db.query("INSERT INTO households (id, name) VALUES ($1, 'Flat'), ($2, 'Old flat')", [HOME, OLD]);
  await db.query("INSERT INTO members (household_id, player_id, joined_at) VALUES ($1, 'me', '2026-11-01'), ($1, 'kit', '2026-11-02'), ($1, 'bo', '2026-11-03')", [HOME]);
  await db.query("INSERT INTO members (household_id, player_id, joined_at) VALUES ($1, 'me', '2026-10-01'), ($1, 'ali', '2026-10-01')", [OLD]);
  assert.deepEqual((await reader.read('me', NOW)).housemates.map((h) => h.id), ['bo', 'kit']);
  await db.query('UPDATE households SET closed_at = now() WHERE id = $1', [HOME]);
  assert.deepEqual((await reader.read('me', NOW)).housemates.map((h) => h.id), ['ali']);
  await db.query('UPDATE households SET closed_at = now() WHERE id = $1', [OLD]);
  assert.equal((await reader.read('me', NOW)).housemates, null, 'no open household reads as null, not an empty one');
}));

test('postgres: anonymous, merged and deleting accounts stay off my boards; an anonymous viewer plays solo', { skip }, () => withDb(async (db, reader) => {
  await db.query("INSERT INTO households (id, name) VALUES ($1, 'Flat')", [HOME]);
  await db.query("INSERT INTO members (household_id, player_id) VALUES ($1, 'me'), ($1, 'jo'), ($1, 'kit'), ($1, 'bo')", [HOME]);
  for (const id of ['jo', 'ali', 'sam']) await friend(db, id < 'me' ? id : 'me', id < 'me' ? 'me' : id, 'accepted', 'full', 'full');
  await db.query("UPDATE players SET status = 'merged', merged_into = 'me' WHERE id = 'sam'");
  await db.query(`INSERT INTO account_deletions (player_id, idempotency_key, status, requested_at, hard_delete_at)
    VALUES ('kit', 'del-kit', 'pending', now(), now() + interval '30 days')`);
  const snap = await reader.read('me', NOW);
  assert.deepEqual(snap.friends.map((f) => f.id), ['ali'], 'jo is anonymous, sam merged');
  assert.deepEqual(snap.housemates.map((h) => h.id), ['bo'], 'jo is anonymous, kit is deleting');
  const anon = await reader.read('jo', NOW);
  assert.deepEqual([anon.me.id, anon.friends, anon.housemates], ['jo', [], null], 'an anonymous viewer plays solo until claim');
}));
