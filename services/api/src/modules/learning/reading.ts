import { randomUUID } from 'node:crypto';
import { xpFor } from '@rift/rules';
import type { Effort } from '@rift/rules';

export type ChapterStatus = 'logged' | 'recall_pending' | 'recall_failed' | 'paid';
export type Book = { id: string; playerId: string; title: string; author: string | null; totalChapters: number; effort: Effort; createdAt: number };
export type Chapter = { bookId: string; chapterNumber: number; title: string | null; notes: string | null; status: ChapterStatus; recallId: string | null; xpAwarded: number | null; paidAt: number | null; idempotencyKey: string | null };
export type RecallContext = { playerId: string; bookId: string; bookTitle: string; author: string | null; chapterNumber: number; chapterTitle: string | null; notes: string | null; questionCount: 2 };
export type RecallSession = { recallId: string; questions: readonly [string, string] };
export type ChapterPayout = { bookId: string; chapterNumber: number; recallId: string; xpAwarded: number; paidAt: string; idempotencyKey: string };
export type SettleResult = { status: 'paid' | 'replayed'; payout: ChapterPayout } | { status: 'already_paid' | 'recall_mismatch' };

/** Spoken Recall check port (E5.R3: Keeper asks 2 questions). Called outside any DB transaction. */
export interface RecallPort { createCheck(ctx: RecallContext): Promise<RecallSession>; }
/** Port. SQL impl settles payouts in SERIALIZABLE tx via conditional UPDATE ... WHERE paid_at IS NULL. */
export interface ReadingStore {
  insertBook(book: Book): Promise<void>; getBook(bookId: string): Promise<Book | null>;
  upsertChapter(ch: Chapter): Promise<Chapter | null>; getChapter(bookId: string, chapterNumber: number): Promise<Chapter | null>;
  linkRecall(bookId: string, chapterNumber: number, recallId: string): Promise<boolean>;
  findByRecallId(recallId: string): Promise<{ book: Book; chapter: Chapter } | null>;
  markRecallFailed(bookId: string, chapterNumber: number, recallId: string): Promise<void>;
  settlePayout(bookId: string, chapterNumber: number, recallId: string, xpAwarded: number, idempotencyKey: string, paidAt: number): Promise<SettleResult>;
}
export type ReadingDeps = { store: ReadingStore; recall: RecallPort; now: () => number; id?: () => string };

const chKey = (bookId: string, n: number) => `${bookId}:${n}`;
const toPayout = (c: Chapter): ChapterPayout => ({ bookId: c.bookId, chapterNumber: c.chapterNumber, recallId: c.recallId!, xpAwarded: c.xpAwarded!, paidAt: new Date(c.paidAt!).toISOString(), idempotencyKey: c.idempotencyKey! });

export function createMemoryReadingStore(): ReadingStore {
  const books = new Map<string, Book>(), chapters = new Map<string, Chapter>(), byRecall = new Map<string, string>(), usedKeys = new Set<string>();
  return {
    async insertBook(book) { books.set(book.id, { ...book }); },
    async getBook(bookId) { const b = books.get(bookId); return b ? { ...b } : null; },
    async upsertChapter(ch) {
      const key = chKey(ch.bookId, ch.chapterNumber), cur = chapters.get(key);
      if (cur && cur.paidAt !== null) return null;
      const next = { ...ch, recallId: cur?.recallId ?? ch.recallId };
      chapters.set(key, next); return { ...next };
    },
    async getChapter(bookId, n) { const c = chapters.get(chKey(bookId, n)); return c ? { ...c } : null; },
    async linkRecall(bookId, n, recallId) {
      const c = chapters.get(chKey(bookId, n));
      if (!c || c.paidAt !== null || byRecall.has(recallId)) return false;
      if (c.recallId) byRecall.delete(c.recallId);
      c.recallId = recallId; c.status = 'recall_pending';
      byRecall.set(recallId, chKey(bookId, n));
      return true;
    },
    async findByRecallId(recallId) {
      const key = byRecall.get(recallId), c = key ? chapters.get(key) : undefined, b = c ? books.get(c.bookId) : undefined;
      return b && c ? { book: { ...b }, chapter: { ...c } } : null;
    },
    async markRecallFailed(bookId, n, recallId) {
      const c = chapters.get(chKey(bookId, n));
      if (c && c.paidAt === null && c.recallId === recallId) c.status = 'recall_failed';
    },
    async settlePayout(bookId, n, recallId, xpAwarded, idempotencyKey, paidAt) {
      const c = chapters.get(chKey(bookId, n));
      if (!c) throw new Error('chapter not found');
      if (c.paidAt !== null) return c.idempotencyKey === idempotencyKey ? { status: 'replayed', payout: toPayout(c) } : { status: 'already_paid' };
      if (c.recallId !== recallId) return { status: 'recall_mismatch' };
      if (usedKeys.has(idempotencyKey)) throw new Error('unique violation: idempotency_key');
      usedKeys.add(idempotencyKey); c.status = 'paid'; c.xpAwarded = xpAwarded; c.paidAt = paidAt; c.idempotencyKey = idempotencyKey;
      return { status: 'paid', payout: toPayout(c) };
    },
  };
}

export async function addBook(deps: Pick<ReadingDeps, 'store' | 'now' | 'id'>, input: { playerId: string; title: string; author?: string | null; totalChapters: number; effort?: Effort }): Promise<Book> {
  const title = input.title.trim();
  if (!title) throw new Error('book title required');
  if (!Number.isInteger(input.totalChapters) || input.totalChapters < 1) throw new Error('totalChapters must be >= 1');
  const book: Book = { id: (deps.id ?? randomUUID)(), playerId: input.playerId, title, author: input.author?.trim() || null, totalChapters: input.totalChapters, effort: input.effort ?? 2, createdAt: deps.now() };
  await deps.store.insertBook(book);
  return book;
}

export async function logChapter(deps: Pick<ReadingDeps, 'store'>, input: { playerId: string; bookId: string; chapterNumber: number; title?: string | null; notes?: string | null }) {
  const book = await deps.store.getBook(input.bookId);
  if (!book || book.playerId !== input.playerId) return { ok: false as const, reason: 'book_not_found' as const };
  if (!Number.isInteger(input.chapterNumber) || input.chapterNumber < 1 || input.chapterNumber > book.totalChapters) return { ok: false as const, reason: 'invalid_chapter' as const };
  const chapter = await deps.store.upsertChapter({ bookId: book.id, chapterNumber: input.chapterNumber, title: input.title?.trim() || null, notes: input.notes?.trim() || null, status: 'logged', recallId: null, xpAwarded: null, paidAt: null, idempotencyKey: null });
  return chapter ? { ok: true as const, chapter } : { ok: false as const, reason: 'already_paid' as const };
}

export async function startRecallCheck(deps: Pick<ReadingDeps, 'store' | 'recall'>, input: { playerId: string; bookId: string; chapterNumber: number }) {
  const book = await deps.store.getBook(input.bookId);
  if (!book || book.playerId !== input.playerId) return { ok: false as const, reason: 'book_not_found' as const };
  const ch = await deps.store.getChapter(book.id, input.chapterNumber);
  if (!ch) return { ok: false as const, reason: 'chapter_not_found' as const };
  if (ch.paidAt !== null) return { ok: false as const, reason: 'already_paid' as const };
  const session = await deps.recall.createCheck({ playerId: input.playerId, bookId: book.id, bookTitle: book.title, author: book.author, chapterNumber: ch.chapterNumber, chapterTitle: ch.title, notes: ch.notes, questionCount: 2 });
  if (!(await deps.store.linkRecall(book.id, ch.chapterNumber, session.recallId))) return { ok: false as const, reason: 'link_failed' as const };
  return { ok: true as const, recallId: session.recallId, bookId: book.id, chapterNumber: ch.chapterNumber, questions: session.questions };
}

export async function completeChapterRecall(deps: Pick<ReadingDeps, 'store' | 'now'>, input: { playerId: string; recallId: string; passed: boolean; idempotencyKey: string }) {
  const found = await deps.store.findByRecallId(input.recallId);
  if (!found || found.book.playerId !== input.playerId) return { ok: false as const, reason: 'recall_not_found' as const };
  const { book, chapter } = found;
  if (!input.passed) {
    if (chapter.paidAt !== null) return { ok: false as const, reason: 'already_paid' as const };
    await deps.store.markRecallFailed(book.id, chapter.chapterNumber, input.recallId);
    return { ok: true as const, paid: false, replayed: false, xpAwarded: 0 };
  }
  const res = await deps.store.settlePayout(book.id, chapter.chapterNumber, input.recallId, xpFor('reading', book.effort), input.idempotencyKey, deps.now());
  if (res.status !== 'paid' && res.status !== 'replayed') return { ok: false as const, reason: res.status === 'already_paid' ? 'already_paid' as const : 'recall_not_found' as const };
  return { ok: true as const, paid: true, replayed: res.status === 'replayed', xpAwarded: res.payout.xpAwarded, payout: res.payout };
}
