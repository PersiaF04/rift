// Recall check (E3.R2, E5.R3): the Keeper asks two questions about a chapter, the spoken
// answer is transcribed and judged. Every vendor sits behind a VendorGuard; a vendor failure
// holds the check as `pending`, never `failed`. Audio and transcripts are never logged.
import type { GuardFailure, VendorGuard } from './guard.ts';

export type RecallContext = { recallId: string; bookTitle: string; chapterNumber: number; chapterTitle?: string };
export type RecallQuestions = { recallId: string; questions: [string, string]; source: 'keeper' | 'fallback' };
export type SpokenAnswer = { recallId: string; audio: Uint8Array; mimeType: string };
export type JudgeInput = { context: RecallContext; questions: [string, string]; transcript: string };
export type JudgeVerdict = { verdict: 'pass' | 'fail'; confidence: number };
export type RecallJudgement =
  | { recallId: string; outcome: 'passed' | 'failed'; reason: 'judged' | 'no_answer' }
  | { recallId: string; outcome: 'pending'; reason: GuardFailure | 'low_confidence' | 'bad_output' };

export interface QuestionWriter { write(ctx: RecallContext, signal: AbortSignal): Promise<string[]>; }
export interface SpeechToText { transcribe(answer: SpokenAnswer, signal: AbortSignal): Promise<string>; }
export interface AnswerJudge { judge(input: JudgeInput, signal: AbortSignal): Promise<JudgeVerdict>; }

export type RecallDeps = {
  writer: QuestionWriter; stt: SpeechToText; judge: AnswerJudge;
  guards: { writer: VendorGuard; stt: VendorGuard; judge: VendorGuard };
  minConfidence?: number;
};

const chapterName = (c: RecallContext) => `chapter ${c.chapterNumber}${c.chapterTitle ? ` ("${c.chapterTitle}")` : ''} of ${c.bookTitle}`;

/** Deterministic questions used when the Keeper's model is unavailable, so the player is never blocked. */
export function fallbackQuestions(ctx: RecallContext): [string, string] {
  return [
    `In your own words, what happened or was argued in ${chapterName(ctx)}?`,
    `What is one idea from ${chapterName(ctx)} you would use or push back on, and why?`,
  ];
}

export async function askRecallQuestions(deps: RecallDeps, ctx: RecallContext): Promise<RecallQuestions> {
  const res = await deps.guards.writer.run((signal) => deps.writer.write(ctx, signal));
  const qs = res.ok && Array.isArray(res.value) ? res.value.filter((q) => typeof q === 'string').map((q) => q.trim()).filter(Boolean) : [];
  const [q1, q2] = qs;
  if (q1 !== undefined && q2 !== undefined) return { recallId: ctx.recallId, questions: [q1, q2], source: 'keeper' };
  return { recallId: ctx.recallId, questions: fallbackQuestions(ctx), source: 'fallback' };
}

export async function judgeRecallAnswer(
  deps: RecallDeps, ctx: RecallContext, questions: [string, string], answer: SpokenAnswer,
): Promise<RecallJudgement> {
  const { recallId } = ctx;
  if (answer.recallId !== recallId) throw new Error('answer does not belong to this recall');
  const heard = await deps.guards.stt.run((signal) => deps.stt.transcribe(answer, signal));
  if (!heard.ok) return { recallId, outcome: 'pending', reason: heard.reason };
  if (typeof heard.value !== 'string') return { recallId, outcome: 'pending', reason: 'bad_output' };
  const transcript = heard.value.trim();
  if (!transcript) return { recallId, outcome: 'failed', reason: 'no_answer' };
  const judged = await deps.guards.judge.run((signal) => deps.judge.judge({ context: ctx, questions, transcript }, signal));
  if (!judged.ok) return { recallId, outcome: 'pending', reason: judged.reason };
  return judgementFromVerdict(recallId, judged.value, deps.minConfidence ?? 0.7);
}

/** Turns the judge's raw output into a judgement; malformed or unsure verdicts wait as pending. */
function judgementFromVerdict(recallId: string, value: JudgeVerdict | undefined, minConfidence: number): RecallJudgement {
  const { verdict, confidence } = value ?? ({} as Partial<JudgeVerdict>);
  if ((verdict !== 'pass' && verdict !== 'fail') || typeof confidence !== 'number') return { recallId, outcome: 'pending', reason: 'bad_output' };
  if (!Number.isFinite(confidence) || confidence < minConfidence) return { recallId, outcome: 'pending', reason: 'low_confidence' };
  return { recallId, outcome: verdict === 'pass' ? 'passed' : 'failed', reason: 'judged' };
}

/** `RIFT_PROVIDERS=replay`: recorded vendor responses keyed by recallId; a miss throws like an outage. */
export function createReplayRecallVendors(rec: Record<string, { questions?: string[]; transcript?: string; verdict?: JudgeVerdict }>) {
  const hit = (id: string) => rec[id] ?? {};
  const miss = (what: string, id: string): never => { throw new Error(`no ${what} recording for ${id}`); };
  return {
    writer: { async write(ctx) { return hit(ctx.recallId).questions ?? miss('questions', ctx.recallId); } } as QuestionWriter,
    stt: { async transcribe(a) { return hit(a.recallId).transcript ?? miss('transcript', a.recallId); } } as SpeechToText,
    judge: { async judge(i) { return hit(i.context.recallId).verdict ?? miss('verdict', i.context.recallId); } } as AnswerJudge,
  };
}
