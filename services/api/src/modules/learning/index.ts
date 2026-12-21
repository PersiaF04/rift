export const MODULE = 'learning';

// Public port of the learning module; other modules import only this file.
export interface Port {}

export { addBook, logChapter, startRecallCheck, completeChapterRecall, createMemoryReadingStore } from './reading.ts';
export type { Book, Chapter, ChapterStatus, ChapterPayout, RecallContext, RecallSession, RecallPort, ReadingStore, ReadingDeps } from './reading.ts';
