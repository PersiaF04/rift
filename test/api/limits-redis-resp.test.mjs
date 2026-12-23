import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { createRedisClient } from '../../services/api/src/limits/redis.ts';

/** A fake Redis that answers the nth command with replies[n], split into 3-byte chunks to exercise partial reads. */
async function fakeRedis(replies) {
  let n = 0;
  const server = createServer((sock) => {
    sock.on('data', async () => {
      const reply = Buffer.from(replies[n++]);
      for (let i = 0; i < reply.length; i += 3) {
        sock.write(reply.subarray(i, i + 3));
        await new Promise((r) => setImmediate(r));
      }
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `redis://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => server.close(r)) };
}

test('RESP parser decodes simple, error, integer, bulk, null and nested array replies across chunks', { timeout: 5000 }, async () => {
  const fake = await fakeRedis(['+OK\r\n', '-ERR nope\r\n', ':42\r\n', '$4\r\nhé!\r\n', '$-1\r\n', '*2\r\n:1\r\n*2\r\n$1\r\na\r\n+b\r\n']);
  const client = createRedisClient(fake.url);
  try {
    assert.equal(await client.cmd('PING'), 'OK');
    await assert.rejects(client.cmd('BAD'), /ERR nope/);
    assert.equal(await client.cmd('INCR', 'k'), 42);
    assert.equal(await client.cmd('GET', 'k'), 'hé!');
    assert.equal(await client.cmd('GET', 'missing'), null);
    assert.deepEqual(await client.cmd('EVAL'), [1, ['a', 'b']]);
  } finally {
    await client.close();
    await fake.close();
  }
});
