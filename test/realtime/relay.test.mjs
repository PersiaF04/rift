import test from 'node:test';
import assert from 'node:assert/strict';
import { createRelay } from '../../services/realtime/src/relay/relay.ts';

function fakeStore(events, { cursor = 0, locked = false } = {}) {
  const s = {
    cursors: { c: cursor }, dead: [], locked,
    async withLock(_c, fn) { return s.locked ? undefined : fn(); },
    async cursor(c) { return s.cursors[c] ?? 0; },
    async readAfter(after, limit) { return events.filter((e) => e.pos > after).sort((a, b) => a.pos - b.pos).slice(0, limit); },
    async advance(c, pos) { s.cursors[c] = pos; },
    async deadLetter(c, e, error) { s.dead.push({ pos: e.pos, error }); s.cursors[c] = e.pos; },
  };
  return s;
}
const evs = [3, 1, 2].map((pos) => ({ pos, type: 'xp.awarded', payload: {} }));
const relay = (store, sink, extra = {}) => createRelay({ consumer: 'c', store, sinks: [sink], ...extra });

test('delivers in pos order and advances the cursor', async () => {
  const seen = [], store = fakeStore(evs);
  assert.equal(await relay(store, { apply: async (e) => void seen.push(e.pos) }).tick(), 3);
  assert.deepEqual(seen, [1, 2, 3]);
  assert.equal(store.cursors.c, 3);
  assert.equal(await relay(store, { apply: async () => {} }).tick(), 0);
});

test('restarts from the stored cursor', async () => {
  const seen = [];
  await relay(fakeStore(evs, { cursor: 2 }), { apply: async (e) => void seen.push(e.pos) }).tick();
  assert.deepEqual(seen, [3]);
});

test('a crash between sink and cursor replays the event', async () => {
  const store = fakeStore(evs), seen = [];
  const adv = store.advance;
  store.advance = async () => { throw new Error('crash'); };
  await assert.rejects(relay(store, { apply: async (e) => void seen.push(e.pos) }).tick());
  store.advance = adv;
  await relay(store, { apply: async (e) => void seen.push(e.pos) }).tick();
  assert.deepEqual(seen, [1, 1, 2, 3]);
});

test('retries a failing sink, then succeeds without dead-lettering', async () => {
  let n = 0;
  const store = fakeStore([evs[1]]);
  await relay(store, { apply: async () => { if (++n < 3) throw new Error('x'); } }).tick();
  assert.equal(n, 3);
  assert.deepEqual(store.dead, []);
  assert.equal(store.cursors.c, 1);
});

test('dead-letters after max attempts and keeps later events in order', async () => {
  const seen = [], store = fakeStore(evs);
  await relay(store, { apply: async (e) => { if (e.pos === 2) throw new Error('poison'); seen.push(e.pos); } }, { maxAttempts: 2 }).tick();
  assert.deepEqual(store.dead, [{ pos: 2, error: 'poison' }]);
  assert.deepEqual(seen, [1, 3]);
  assert.equal(store.cursors.c, 3);
});

test('a worker that does not hold the lock does nothing', async () => {
  const seen = [];
  const n = await relay(fakeStore(evs, { locked: true }), { apply: async (e) => void seen.push(e.pos) }).tick();
  assert.equal(n, 0);
  assert.deepEqual(seen, []);
});

test('run sleeps when idle and stops on abort', async () => {
  const ac = new AbortController(), sleeps = [];
  await relay(fakeStore([]), { apply: async () => {} }, { idleMs: 7, sleep: async (ms) => { sleeps.push(ms); ac.abort(); } }).run(ac.signal);
  assert.deepEqual(sleeps, [7]);
});
