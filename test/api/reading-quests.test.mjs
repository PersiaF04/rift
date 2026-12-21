import test from 'node:test';
import assert from 'node:assert/strict';
import { xpFor } from '../../packages/rules/src/index.ts';
import { addBook, logChapter, startRecallCheck, completeChapterRecall, createMemoryReadingStore } from '../../services/api/src/modules/learning/index.ts';

function mk() {
  let n = 0;
  const contexts = [];
  const recall = { async createCheck(ctx) { contexts.push(ctx); return { recallId: `rec-${++n}`, questions: [`Explain ${ctx.bookTitle} ch.${ctx.chapterNumber}?`, 'What is the main trade-off?'] }; } };
  return { contexts, deps: { store: createMemoryReadingStore(), recall, now: () => 1_700_000_000_000, id: () => `book-${++n}` } };
}

test('book and chapter tracking feeds the Recall check with 2 questions and pays rules XP', async () => {
  const { deps, contexts } = mk();
  const book = await addBook(deps, { playerId: 'p1', title: 'DDIA', author: 'Kleppmann', totalChapters: 12, effort: 3 });
  assert.equal((await logChapter(deps, { playerId: 'p1', bookId: book.id, chapterNumber: 8, title: 'Trouble with Distributed Systems', notes: 'fencing tokens' })).ok, true);
  const started = await startRecallCheck(deps, { playerId: 'p1', bookId: book.id, chapterNumber: 8 });
  assert.equal(started.ok, true);
  assert.equal(started.questions.length, 2);
  assert.deepEqual(contexts[0], { playerId: 'p1', bookId: book.id, bookTitle: 'DDIA', author: 'Kleppmann', chapterNumber: 8, chapterTitle: 'Trouble with Distributed Systems', notes: 'fencing tokens', questionCount: 2 });
  const done = await completeChapterRecall(deps, { playerId: 'p1', recallId: started.recallId, passed: true, idempotencyKey: 'key-1' });
  assert.equal(done.ok && done.paid && !done.replayed, true);
  assert.equal(done.xpAwarded, xpFor('reading', 3));
});

test('a chapter cannot pay twice: concurrent race, idempotent replay, re-recall and re-log', async () => {
  const { deps } = mk();
  const book = await addBook(deps, { playerId: 'p1', title: 'Clean Architecture', totalChapters: 10, effort: 2 });
  await logChapter(deps, { playerId: 'p1', bookId: book.id, chapterNumber: 1 });
  const started = await startRecallCheck(deps, { playerId: 'p1', bookId: book.id, chapterNumber: 1 });
  assert.equal(started.ok, true);
  const results = await Promise.all(['k1', 'k2', 'k3'].map((k) => completeChapterRecall(deps, { playerId: 'p1', recallId: started.recallId, passed: true, idempotencyKey: k })));
  assert.equal(results.filter((r) => r.ok && r.paid).length, 1);
  assert.equal(results.filter((r) => !r.ok && r.reason === 'already_paid').length, 2);
  const winner = results.find((r) => r.ok && r.paid);
  const replay = await completeChapterRecall(deps, { playerId: 'p1', recallId: started.recallId, passed: true, idempotencyKey: winner.payout.idempotencyKey });
  assert.equal(replay.ok && replay.replayed && replay.xpAwarded === xpFor('reading', 2), true);
  assert.deepEqual(await startRecallCheck(deps, { playerId: 'p1', bookId: book.id, chapterNumber: 1 }), { ok: false, reason: 'already_paid' });
  assert.deepEqual(await logChapter(deps, { playerId: 'p1', bookId: book.id, chapterNumber: 1 }), { ok: false, reason: 'already_paid' });
  assert.equal(await deps.store.upsertChapter({ bookId: book.id, chapterNumber: 1, title: 'Overwrite', notes: null, status: 'logged', recallId: null, xpAwarded: null, paidAt: null, idempotencyKey: null }), null);
});

test('failed Recall pays 0 XP, allows retry, and invalidates stale recall links', async () => {
  const { deps } = mk();
  const book = await addBook(deps, { playerId: 'p1', title: 'SRE Book', totalChapters: 5, effort: 1 });
  await logChapter(deps, { playerId: 'p1', bookId: book.id, chapterNumber: 2 });
  const first = await startRecallCheck(deps, { playerId: 'p1', bookId: book.id, chapterNumber: 2 });
  assert.equal(first.ok, true);
  assert.deepEqual(await completeChapterRecall(deps, { playerId: 'p1', recallId: first.recallId, passed: false, idempotencyKey: 'k-fail' }), { ok: true, paid: false, replayed: false, xpAwarded: 0 });
  const retry = await startRecallCheck(deps, { playerId: 'p1', bookId: book.id, chapterNumber: 2 });
  assert.equal(retry.ok, true);
  assert.deepEqual(await completeChapterRecall(deps, { playerId: 'p1', recallId: first.recallId, passed: true, idempotencyKey: 'k-stale' }), { ok: false, reason: 'recall_not_found' });
  assert.deepEqual(await deps.store.settlePayout(book.id, 2, first.recallId, 10, 'k-superseded', 1_700_000_000_000), { status: 'recall_mismatch' });
  const pass = await completeChapterRecall(deps, { playerId: 'p1', recallId: retry.recallId, passed: true, idempotencyKey: 'k-pass' });
  assert.equal(pass.ok && pass.xpAwarded === xpFor('reading', 1), true);
});

test('validation and ownership guard books, chapter bounds and Recall completion', async () => {
  const { deps } = mk();
  await assert.rejects(() => addBook(deps, { playerId: 'p1', title: '   ', totalChapters: 3 }));
  await assert.rejects(() => addBook(deps, { playerId: 'p1', title: 'X', totalChapters: 0 }));
  const book = await addBook(deps, { playerId: 'p1', title: 'SICP', totalChapters: 5 });
  assert.deepEqual(await logChapter(deps, { playerId: 'p2', bookId: book.id, chapterNumber: 1 }), { ok: false, reason: 'book_not_found' });
  assert.deepEqual(await logChapter(deps, { playerId: 'p1', bookId: book.id, chapterNumber: 6 }), { ok: false, reason: 'invalid_chapter' });
  assert.deepEqual(await startRecallCheck(deps, { playerId: 'p1', bookId: book.id, chapterNumber: 1 }), { ok: false, reason: 'chapter_not_found' });
  await logChapter(deps, { playerId: 'p1', bookId: book.id, chapterNumber: 1 });
  const started = await startRecallCheck(deps, { playerId: 'p1', bookId: book.id, chapterNumber: 1 });
  assert.equal(started.ok, true);
  assert.deepEqual(await completeChapterRecall(deps, { playerId: 'p2', recallId: started.recallId, passed: true, idempotencyKey: 'k-p2' }), { ok: false, reason: 'recall_not_found' });
  assert.deepEqual(await completeChapterRecall(deps, { playerId: 'p1', recallId: 'unknown', passed: true, idempotencyKey: 'k-u' }), { ok: false, reason: 'recall_not_found' });
});
