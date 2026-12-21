export const MODULE = 'learning';

// Public port of the learning module; other modules import only this file.
export interface Port {}

export { OFFICIAL_PROVIDERS, replayKey, verifyCodingSubmission, createFakeCodingService, createReplayCodingService } from './linked-service.ts';
export type { LinkedCodingProvider, SubmissionQuery, AcceptedSubmission, SubmissionProofResult, LinkedCodingService } from './linked-service.ts';
export { SYSTEM_DESIGN_RUBRIC_V1, getRubric, scoreSystemDesign } from './rubric.ts';
export type { RubricCriterion, SystemDesignRubric, RubricCriterionResult, RubricEvaluation } from './rubric.ts';
export { addBook, logChapter, startRecallCheck, completeChapterRecall, createMemoryReadingStore } from './reading.ts';
export type { Book, Chapter, ChapterStatus, ChapterPayout, RecallContext, RecallSession, RecallPort, ReadingStore, ReadingDeps } from './reading.ts';
