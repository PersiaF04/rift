import test from 'node:test';
import assert from 'node:assert/strict';
import { createRelay } from '../../services/realtime/src/relay/relay.ts';
import { createLeaderboard, weekKey } from '../../services/realtime/src/leaderboard/leaderboard.ts';
import { createMemoryLeaderboardStore } from '../../services/realtime/src/leaderboard/memory-store.ts';

const W51 = '2026-12-20T23:59:59Z', W52 = '2026-12-21T00:00:00Z';
const awards = [
  { pos: 1, playerId: 'alice', xp: 40, occurredAt: W52, householdId: 'h1' },
  { pos: 2, playerId: 'bob', xp: 70, occurredAt: W52, householdId: 'h1' },
  { pos: 3, playerId: 'cara', xp: 40, occurredAt: W52, householdId: 'h1' },
  { pos: 4, playerId: 'dan', xp: 90, occurredAt: W52, householdId: 'h2' },
  { pos: 5, playerId: 'alice', xp: 100, occurredAt: W51, householdId: 'h1' },
];
const toEvents = (recs) => [
  ...recs.map(({ pos, ...payload }) => ({ pos, type: 'xp.awarded', payload })),
  { pos: 99, type: 'rota.claimed', payload: {} },
];
function fakeOutbox(events) {
  let cur = 0;
  return {
    dead: [],
    async withLock(_c, fn) { return fn(); },
    async cursor() { return cur; },
    async readAfter(after, limit) { return events.filter((e) => e.pos > after).sort((a, b) => a.pos - b.pos).slice(0, limit); },
    async advance(_c, pos) { cur = pos; },
    async deadLetter(_c, e, error) { this.dead.push({ pos: e.pos, error }); cur = e.pos; },
  };
}

test('weekKey resets Monday 00:00 UTC and handles ISO year boundaries', () => {
  assert.equal(weekKey(W51), '2026-W51');
  assert.equal(weekKey(W52), '2026-W52');
  assert.equal(weekKey('2026-12-31T23:59:59Z'), '2026-W53');
  assert.equal(weekKey('2027-01-04T00:00:00Z'), '2027-W01');
  assert.throws(() => weekKey('not-a-date'), RangeError);
});

test('relay feeds household and friends leaderboards with weekly reset and ties', async () => {
  const lb = createLeaderboard(createMemoryLeaderboardStore());
  await createRelay({ consumer: 'lb', store: fakeOutbox(toEvents(awards)), sinks: [lb.sink] }).tick();
  assert.deepEqual(await lb.household('h1', W52), [
    { rank: 1, playerId: 'bob', xp: 70 }, { rank: 2, playerId: 'alice', xp: 40 }, { rank: 2, playerId: 'cara', xp: 40 },
  ]);
  assert.deepEqual(await lb.household('h1', W51), [{ rank: 1, playerId: 'alice', xp: 100 }]);
  assert.deepEqual(await lb.friends('alice', ['dan', 'eve', 'alice'], W52), [
    { rank: 1, playerId: 'dan', xp: 90 }, { rank: 2, playerId: 'alice', xp: 40 }, { rank: 3, playerId: 'eve', xp: 0 },
  ]);
});

test('sink is idempotent on event.pos replay and dead-letters malformed awards', async () => {
  const lb = createLeaderboard(createMemoryLeaderboardStore());
  const ev = { pos: 1, type: 'xp.awarded', payload: { playerId: 'alice', xp: 50, occurredAt: W52, householdId: 'h1' } };
  await lb.sink.apply(ev);
  await lb.sink.apply(ev);
  assert.deepEqual(await lb.household('h1', W52), [{ rank: 1, playerId: 'alice', xp: 50 }]);
  const outbox = fakeOutbox([{ pos: 2, type: 'xp.awarded', payload: { playerId: '', xp: 10, occurredAt: W52 } }]);
  await createRelay({ consumer: 'lb', store: outbox, sinks: [lb.sink], maxAttempts: 1 }).tick();
  assert.equal(outbox.dead.length, 1);
});

test('rebuild from Postgres reproduces exact outbox-fed household and friends state', async () => {
  const live = createLeaderboard(createMemoryLeaderboardStore());
  await createRelay({ consumer: 'lb', store: fakeOutbox(toEvents(awards)), sinks: [live.sink] }).tick();
  const rebuilt = createLeaderboard(createMemoryLeaderboardStore());
  await rebuilt.sink.apply({ pos: 777, type: 'xp.awarded', payload: { playerId: 'stale', xp: 999, occurredAt: W52, householdId: 'h1' } });
  const count = await rebuilt.rebuild({ async *readAwards() { for (const a of awards) yield a; } });
  assert.equal(count, awards.length);
  assert.deepEqual(await rebuilt.household('h1', W52), await live.household('h1', W52));
  assert.deepEqual(await rebuilt.household('h1', W51), await live.household('h1', W51));
  assert.deepEqual(await rebuilt.friends('alice', ['bob', 'dan', 'eve'], W52), await live.friends('alice', ['bob', 'dan', 'eve'], W52));
});

test('sink names the bad field of a malformed award and ignores a blank householdId', async () => {
  const lb = createLeaderboard(createMemoryLeaderboardStore());
  const apply = (pos, payload) => lb.sink.apply({ pos, type: 'xp.awarded', payload });
  await assert.rejects(apply(1, null), /payload must be an object/);
  await assert.rejects(apply(2, { playerId: 7, xp: 1, occurredAt: W52 }), /requires playerId/);
  await assert.rejects(apply(3, { playerId: 'a', xp: Infinity, occurredAt: W52 }), /requires finite xp/);
  await assert.rejects(apply(4, { playerId: 'a', xp: 1, occurredAt: '' }), /requires occurredAt/);
  await apply(5, { playerId: 'a', xp: 5, occurredAt: W52, householdId: '' });
  assert.deepEqual(await lb.household('', W52), []);
  assert.deepEqual(await lb.friends('a', [], W52), [{ rank: 1, playerId: 'a', xp: 5 }]);
});
