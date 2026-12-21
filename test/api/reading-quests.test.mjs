import test from 'node:test';
import assert from 'node:assert/strict';
import { xpFor } from '@rift/rules';
import { addBook, startChapterRecall, settleChapterRecall, createMemoryReadingStore } from '../../services/api/src/modules/learning/index.ts';

function mk() {
  const jobs = [];
  let seq = 0;
  const store = createMemoryReadingStore();
  const deps = { store, recallQueue: { async enqueue(job) { jobs.push(job); } }, now: () => new Date('2026-12-21T15:00:00Z'), id: () => `id-${++seq}` };
  return { deps, store, jobs };
}

test('addBook and startChapterRecall validate inputs and chapter bounds', async () => {
  const { deps } = mk();
  await assert.rejects(() => addBook(deps, { playerId: 'p1', title: '   ', totalChapters: 5 }));
  await assert.rejects(() => addBook(deps, { playerId: 'p1', title: 'DDIA', totalChapters: 0 }));
  const book = await addBook(deps, { playerId: 'p1', title: 'DDIA', author: 'Kleppmann', totalChapters: 12 });
  await assert.rejects(() => startChapterRecall(deps, { playerId: 'p1', bookId: book.id, chapterNumber: 13, idempotencyKey: 'k1' }));
  await assert.rejects(() => startChapterRecall(deps, { playerId: 'p2', bookId: book.id, chapterNumber: 1, idempotencyKey: 'k1' }));
});

test('Recall link commits pending state before enqueuing 2-question job and deduplicates retries', async () => {
  const { deps, store, jobs } = mk();
  const book = await addBook(deps, { playerId: 'p1', title: 'DDIA', totalChapters: 12 });
  let statusAtEnqueue;
  deps.recallQueue = { async enqueue(job) { statusAtEnqueue = (await store.listChapters('p1', book.id))[0]?.status; jobs.push(job); } };

  const first = await startChapterRecall(deps, { playerId: 'p1', bookId: book.id, chapterNumber: 3, chapterTitle: 'Storage', idempotencyKey: 's1' });
  assert.equal(first.status, 'enqueued');
  assert.equal(statusAtEnqueue, 'recall_pending');
  assert.deepEqual(jobs, [{ recallId: first.recallId, playerId: 'p1', bookId: book.id, bookTitle: 'DDIA', chapterNumber: 3, chapterTitle: 'Storage', questionCount: 2, idempotencyKey: 's1' }]);
  assert.deepEqual(await startChapterRecall(deps, { playerId: 'p1', bookId: book.id, chapterNumber: 3, idempotencyKey: 's1' }), first);
  assert.equal(jobs.length, 1);
  assert.deepEqual(await startChapterRecall(deps, { playerId: 'p1', bookId: book.id, chapterNumber: 3, idempotencyKey: 's2' }), { status: 'recall_in_progress' });
});

test('a chapter pays reading XP once and cannot pay twice across retries or races', async () => {
  const { deps, jobs } = mk();
  const book = await addBook(deps, { playerId: 'p1', title: 'Clean Architecture', totalChapters: 10 });
  const started = await startChapterRecall(deps, { playerId: 'p1', bookId: book.id, chapterNumber: 1, idempotencyKey: 's1' });
  assert.equal(started.status, 'enqueued');

  const race = await Promise.all([1, 2, 3, 4].map((n) =>
    settleChapterRecall(deps, { playerId: 'p1', recallId: started.recallId, outcome: 'passed', effort: 2, idempotencyKey: `pay-${n}` }),
  ));
  assert.equal(race.filter((r) => r.status === 'paid').length, 1);
  assert.equal(race.reduce((sum, r) => sum + r.xp, 0), xpFor('reading', 2));
  assert.equal(race.filter((r) => r.status === 'already_paid' && r.xp === 0).length, 3);
  assert.deepEqual(await startChapterRecall(deps, { playerId: 'p1', bookId: book.id, chapterNumber: 1, idempotencyKey: 's2' }), { status: 'already_paid' });
  assert.equal(jobs.length, 1);
});

test('vendor outage stays pending without rejection; failed Recall allows retry and keeps start keys bound', async () => {
  const { deps, jobs } = mk();
  const book = await addBook(deps, { playerId: 'p1', title: 'SRE Book', totalChapters: 8 });
  const s1 = await startChapterRecall(deps, { playerId: 'p1', bookId: book.id, chapterNumber: 2, idempotencyKey: 's1' });
  assert.equal(s1.status, 'enqueued');
  assert.deepEqual(await settleChapterRecall(deps, { playerId: 'p1', recallId: s1.recallId, outcome: 'pending', effort: 1, idempotencyKey: 'p1' }), { status: 'pending', recallId: s1.recallId, xp: 0 });
  assert.deepEqual(await settleChapterRecall(deps, { playerId: 'p1', recallId: s1.recallId, outcome: 'failed', effort: 1, idempotencyKey: 'p2' }), { status: 'retry', recallId: s1.recallId, xp: 0 });
  assert.deepEqual(await startChapterRecall(deps, { playerId: 'p1', bookId: book.id, chapterNumber: 2, idempotencyKey: 's1' }), s1);
  assert.equal(jobs.length, 1);

  const s2 = await startChapterRecall(deps, { playerId: 'p1', bookId: book.id, chapterNumber: 2, idempotencyKey: 's2' });
  assert.equal(s2.status, 'enqueued');
  assert.deepEqual(await startChapterRecall(deps, { playerId: 'p1', bookId: book.id, chapterNumber: 2, idempotencyKey: 's1' }), s1);
  assert.deepEqual(await settleChapterRecall(deps, { playerId: 'p1', recallId: s2.recallId, outcome: 'passed', effort: 3, idempotencyKey: 'p3' }), { status: 'paid', recallId: s2.recallId, xp: xpFor('reading', 3) });
});

test('failed enqueue releases pending chapter so retry can enqueue cleanly', async () => {
  const { deps, jobs } = mk();
  const book = await addBook(deps, { playerId: 'p1', title: 'DDIA', totalChapters: 5 });
  let fail = true;
  deps.recallQueue = { async enqueue(job) { if (fail) { fail = false; throw new Error('queue down'); } jobs.push(job); } };
  await assert.rejects(() => startChapterRecall(deps, { playerId: 'p1', bookId: book.id, chapterNumber: 1, idempotencyKey: 's1' }));
  const retried = await startChapterRecall(deps, { playerId: 'p1', bookId: book.id, chapterNumber: 1, idempotencyKey: 's1' });
  assert.equal(retried.status, 'enqueued');
  assert.equal(jobs.length, 1);
});
