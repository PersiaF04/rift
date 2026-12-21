import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryOutbox } from '../../services/api/src/db/outbox.ts';
import { createRelay } from '../../services/realtime/src/relay/relay.ts';

function awardXp(outbox, player, amount, key, { crashBeforeCommit = false } = {}) {
  return outbox.tx((tx) => {
    tx.put(`xp:${player}`, (tx.get(`xp:${player}`) ?? 0) + amount);
    const ev = tx.append({ idempotencyKey: key, type: 'xp.awarded', payload: { player, amount } });
    if (crashBeforeCommit) throw new Error('crash before commit');
    return ev;
  }, { isolation: 'SERIALIZABLE' });
}

function createConsumer(hook = () => {}) {
  const xp = new Map(), seen = new Set(), order = [];
  return {
    xp, seen, order,
    wipe() { xp.clear(); seen.clear(); order.length = 0; },
    async apply(event) {
      assert.ok(event.id, 'event must carry a message id');
      if (seen.has(event.id)) return;
      hook(event);
      const { player, amount } = event.payload;
      xp.set(player, (xp.get(player) ?? 0) + amount);
      seen.add(event.id);
      order.push(event.pos);
    },
  };
}

test('write + outbox share one transaction: crash before commit rolls back both', async () => {
  const outbox = createMemoryOutbox(), consumer = createConsumer();
  await assert.rejects(awardXp(outbox, 'p1', 40, 'k1', { crashBeforeCommit: true }), /crash before commit/);
  assert.equal(outbox.getDomain('xp:p1'), undefined);
  assert.deepEqual(outbox.events(), []);
  assert.equal(await createRelay({ consumer: 'lb', store: outbox, sinks: [consumer] }).tick(), 0);
  assert.equal(consumer.xp.get('p1'), undefined);
});

test('duplicate idempotency key in the same transaction neither double-writes nor emits', async () => {
  const outbox = createMemoryOutbox();
  await awardXp(outbox, 'p1', 40, 'k-dup');
  await assert.rejects(awardXp(outbox, 'p1', 40, 'k-dup'), /unique violation/);
  assert.equal(outbox.getDomain('xp:p1'), 40);
  assert.equal(outbox.events().length, 1);
  assert.deepEqual(outbox.isolations(), ['SERIALIZABLE']);
});

test('unique ids, pos ordering, and commit-before-ack delivery', async () => {
  const outbox = createMemoryOutbox(), consumer = createConsumer();
  const [a, b, c] = await Promise.all([
    awardXp(outbox, 'p1', 10, 'k1'),
    awardXp(outbox, 'p1', 25, 'k2'),
    awardXp(outbox, 'p2', 50, 'k3'),
  ]);
  assert.notEqual(a.id, b.id);
  assert.deepEqual([a.pos, b.pos, c.pos], [1, 2, 3]);
  assert.equal(await createRelay({ consumer: 'lb', store: outbox, sinks: [consumer] }).tick(), 3);
  assert.deepEqual(consumer.order, [1, 2, 3]);
  assert.equal(consumer.xp.get('p1'), 35);
  assert.equal(consumer.xp.get('p2'), 50);
  assert.equal(await outbox.cursor('lb'), 3);
});

test('crash after consumer commit and before cursor advance replays without double-applying', async () => {
  const outbox = createMemoryOutbox(), consumer = createConsumer();
  await awardXp(outbox, 'p1', 30, 'k1');
  await awardXp(outbox, 'p1', 20, 'k2');
  const origAdvance = outbox.advance;
  outbox.advance = async () => { throw new Error('crash before ack'); };
  const relay = createRelay({ consumer: 'lb', store: outbox, sinks: [consumer] });
  await assert.rejects(relay.tick(), /crash before ack/);
  assert.equal(consumer.xp.get('p1'), 30);
  assert.equal(await outbox.cursor('lb'), 0);
  outbox.advance = origAdvance;
  assert.equal(await relay.tick(), 2);
  assert.equal(consumer.xp.get('p1'), 50);
  assert.equal(await outbox.cursor('lb'), 2);
});

test('crash inside consumer before commit retries cleanly without dead-lettering', async () => {
  const outbox = createMemoryOutbox();
  await awardXp(outbox, 'p1', 40, 'k1');
  let tries = 0;
  const consumer = createConsumer(() => { if (++tries < 3) throw new Error('transient'); });
  await createRelay({ consumer: 'lb', store: outbox, sinks: [consumer], maxAttempts: 3 }).tick();
  assert.equal(tries, 3);
  assert.equal(consumer.xp.get('p1'), 40);
  assert.deepEqual(outbox.deadLetters(), []);
  assert.equal(outbox.isStale('lb'), false);
});

test('poison event dead-letters, flags consumer stale, and rebuild restores derived state', async () => {
  const outbox = createMemoryOutbox();
  const [e1, e2, e3] = [await awardXp(outbox, 'p1', 15, 'k1'), await awardXp(outbox, 'p1', 25, 'k2'), await awardXp(outbox, 'p1', 60, 'k3')];
  let poison = true;
  const consumer = createConsumer((ev) => { if (poison && ev.id === e2.id) throw new Error('poison'); });
  const relay = createRelay({ consumer: 'lb', store: outbox, sinks: [consumer], maxAttempts: 2 });
  await relay.tick();
  assert.deepEqual(outbox.deadLetters(), [{ consumer: 'lb', pos: e2.pos, id: e2.id, error: 'poison' }]);
  assert.equal(outbox.isStale('lb'), true);
  assert.deepEqual(consumer.order, [e1.pos, e3.pos]);
  assert.equal(consumer.xp.get('p1'), 75);

  poison = false;
  consumer.wipe();
  await outbox.resetCursor('lb');
  await relay.tick();
  assert.equal(outbox.isStale('lb'), false);
  assert.deepEqual(consumer.order, [e1.pos, e2.pos, e3.pos]);
  assert.equal(consumer.xp.get('p1'), outbox.getDomain('xp:p1'));
});
