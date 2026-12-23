import { randomUUID } from 'node:crypto';
import { xpFor } from '@rift/rules';
import type { Effort } from '@rift/rules';

export type ChapterStatus = 'unread' | 'recall_pending' | 'completed';
export type RecallOutcome = 'passed' | 'failed' | 'pending';
export type Book = { id: string; playerId: string; title: string; author?: string; totalChapters: number; createdAt: string };
export type Chapter = { id: string; bookId: string; playerId: string; chapterNumber: number; title?: string; status: ChapterStatus; recallId: string | null; paidAt: string | null };
export type RecallJob = { recallId: string; playerId: string; bookId: string; bookTitle: string; chapterNumber: number; chapterTitle?: string; questionCount: 2; idempotencyKey: string };
export type StartRecallResult = { status: 'enqueued'; recallId: string } | { status: 'already_paid' | 'recall_in_progress' };
export type ChapterSettlement = { status: 'paid' | 'already_paid' | 'pending' | 'retry'; recallId: string; xp: number };
export type BeginRecallResult = { status: 'started' | 'deduplicated'; recallId: string } | { status: 'already_paid' | 'recall_in_progress' };

/** Port. SQL stores enforce one-time payout with SERIALIZABLE / FOR UPDATE + UNIQUE (book_id, chapter_number). */
export interface ReadingStore {
  insertBook(book: Book): Promise<void>;
  getBook(playerId: string, bookId: string): Promise<Book | null>;
  listChapters(playerId: string, bookId: string): Promise<Chapter[]>;
  beginRecall(input: { playerId: string; bookId: string; chapterNumber: number; chapterTitle?: string; chapterId: string; recallId: string; idempotencyKey: string }): Promise<BeginRecallResult>;
  abortPendingRecall(playerId: string, recallId: string): Promise<void>;
  settleRecall(input: { playerId: string; recallId: string; outcome: RecallOutcome; xp: number; now: string; idempotencyKey: string }): Promise<ChapterSettlement | null>;
}

export interface RecallQueue { enqueue(job: RecallJob): Promise<void>; }
export type ReadingDeps = { store: ReadingStore; recallQueue: RecallQueue; now: () => Date; id?: () => string };

export async function addBook(deps: ReadingDeps, input: { playerId: string; title: string; author?: string; totalChapters: number }): Promise<Book> {
  const title = input.title.trim();
  if (!title) throw new Error('book title is required');
  if (!Number.isInteger(input.totalChapters) || input.totalChapters < 1) throw new Error('totalChapters must be >= 1');
  const book: Book = {
    id: (deps.id ?? randomUUID)(), playerId: input.playerId, title,
    ...(input.author?.trim() ? { author: input.author.trim() } : {}),
    totalChapters: input.totalChapters, createdAt: deps.now().toISOString(),
  };
  await deps.store.insertBook(book);
  return book;
}

type StartRecallInput = { playerId: string; bookId: string; chapterNumber: number; chapterTitle?: string; idempotencyKey: string };

/** Queues question writing for a newly started recall; if the queue fails, the pending recall is aborted so a retry can start it again. */
async function enqueueRecallOrAbort(deps: ReadingDeps, book: Book, input: StartRecallInput, recallId: string): Promise<void> {
  try {
    await deps.recallQueue.enqueue({
      recallId, playerId: input.playerId, bookId: book.id, bookTitle: book.title,
      chapterNumber: input.chapterNumber, ...(input.chapterTitle ? { chapterTitle: input.chapterTitle } : {}),
      questionCount: 2, idempotencyKey: input.idempotencyKey,
    });
  } catch (err) { await deps.store.abortPendingRecall(input.playerId, recallId); throw err; }
}

export async function startChapterRecall(deps: ReadingDeps, input: StartRecallInput): Promise<StartRecallResult> {
  if (!input.idempotencyKey.trim()) throw new Error('idempotencyKey is required');
  const book = await deps.store.getBook(input.playerId, input.bookId);
  if (!book) throw new Error('book not found');
  if (!Number.isInteger(input.chapterNumber) || input.chapterNumber < 1 || input.chapterNumber > book.totalChapters) throw new Error('chapterNumber out of range');
  const gen = deps.id ?? randomUUID;
  const res = await deps.store.beginRecall({ ...input, chapterId: gen(), recallId: gen() });
  if (res.status !== 'started' && res.status !== 'deduplicated') return { status: res.status };
  const { recallId } = res;
  if (res.status === 'started') await enqueueRecallOrAbort(deps, book, input, recallId);
  return { status: 'enqueued', recallId };
}

export async function settleChapterRecall(
  deps: ReadingDeps,
  input: { playerId: string; recallId: string; outcome: RecallOutcome; effort: Effort; idempotencyKey: string },
): Promise<ChapterSettlement> {
  const xp = input.outcome === 'passed' ? xpFor('reading', input.effort) : 0;
  const res = await deps.store.settleRecall({ ...input, xp, now: deps.now().toISOString() });
  if (!res) throw new Error('recall not found');
  return res;
}

export function createMemoryReadingStore(): ReadingStore {
  const books = new Map<string, Book>(), chapters = new Map<string, Chapter>();
  const byRecall = new Map<string, string>(), startKeys = new Map<string, string>(), recallKeys = new Map<string, string>(), payouts = new Set<string>();
  const key = (bookId: string, n: number) => `${bookId}:${n}`;
  return {
    async insertBook(book) { books.set(book.id, { ...book }); },
    async getBook(playerId, bookId) { const b = books.get(bookId); return b && b.playerId === playerId ? { ...b } : null; },
    async listChapters(playerId, bookId) {
      return [...chapters.values()].filter((c) => c.playerId === playerId && c.bookId === bookId).sort((a, b) => a.chapterNumber - b.chapterNumber).map((c) => ({ ...c }));
    },
    async beginRecall(input) {
      const k = key(input.bookId, input.chapterNumber), sk = `${input.playerId}:${input.idempotencyKey}`;
      const prev = startKeys.get(sk);
      if (prev) return { status: 'deduplicated', recallId: prev };
      const existing = chapters.get(k);
      if (payouts.has(k) || existing?.paidAt) return { status: 'already_paid' };
      if (existing?.status === 'recall_pending') return { status: 'recall_in_progress' };
      const ch: Chapter = {
        id: existing?.id ?? input.chapterId, bookId: input.bookId, playerId: input.playerId,
        chapterNumber: input.chapterNumber, ...(input.chapterTitle ? { title: input.chapterTitle } : {}),
        status: 'recall_pending', recallId: input.recallId, paidAt: null,
      };
      chapters.set(k, ch); byRecall.set(input.recallId, k); startKeys.set(sk, input.recallId); recallKeys.set(input.recallId, sk);
      return { status: 'started', recallId: input.recallId };
    },
    async abortPendingRecall(playerId, recallId) {
      const k = byRecall.get(recallId), ch = k ? chapters.get(k) : undefined;
      if (!k || !ch || ch.playerId !== playerId || ch.status !== 'recall_pending' || ch.recallId !== recallId) return;
      ch.status = 'unread'; ch.recallId = null; byRecall.delete(recallId);
      const sk = recallKeys.get(recallId); if (sk) { startKeys.delete(sk); recallKeys.delete(recallId); }
    },
    async settleRecall(input) {
      const k = byRecall.get(input.recallId), ch = k ? chapters.get(k) : undefined;
      if (!k || !ch || ch.playerId !== input.playerId) return null;
      if (payouts.has(k) || ch.paidAt) return { status: 'already_paid', recallId: input.recallId, xp: 0 };
      if (ch.recallId !== input.recallId) return null;
      if (input.outcome === 'pending') return { status: 'pending', recallId: input.recallId, xp: 0 };
      if (input.outcome === 'failed') { ch.status = 'unread'; ch.recallId = null; return { status: 'retry', recallId: input.recallId, xp: 0 }; }
      payouts.add(k); ch.status = 'completed'; ch.paidAt = input.now;
      return { status: 'paid', recallId: input.recallId, xp: input.xp };
    },
  };
}
