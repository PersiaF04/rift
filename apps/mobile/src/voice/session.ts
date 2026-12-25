import type { ApiError, IdempotencyKey, Rift, Verdict } from '../api/types.ts';
import type { RiftProvider } from '../providers/RiftProvider.ts';
import { parseVoiceCommand } from './commands.ts';
import { createCaptionedSpeechOut, silentSpeechOut, unavailableSpeechIn, type SpeechInPort, type SpeechOutPort } from './ports.ts';
import { appealSpeech, listenErrorLine, recallQuestions, riftPrompt, verdictSpeech } from './recall.ts';

export type VoicePhase = 'idle' | 'listening' | 'speaking' | 'empty' | 'error' | 'offline';
export type VoiceSnapshot = {
  phase: VoicePhase; handsBusy: boolean; activeRift?: Rift; accepted: boolean; recallStep: 0 | 1 | 2;
  answers: readonly string[]; lastProofId?: string; lastVerdict?: Verdict; captions: readonly string[]; error?: string;
};
type Options = {
  provider: RiftProvider; speechIn?: SpeechInPort; speechOut?: SpeechOutPort;
  newKey: () => IdempotencyKey; muted?: boolean; onUpdate?: (s: VoiceSnapshot) => void;
};

// Pure, I/O-injected voice-first loop: start Rift → 2-question Recall → spoken verdict & appeal.
export function createVoiceSession({
  provider, speechIn = unavailableSpeechIn, speechOut = silentSpeechOut, newKey, muted = false, onUpdate,
}: Options) {
  let state: VoiceSnapshot = { phase: 'idle', handsBusy: false, accepted: false, recallStep: 0, answers: [], captions: [] }, stopped = false;
  const keys: { accept?: IdempotencyKey; proof?: IdempotencyKey; appeal?: IdempotencyKey } = {};
  const emit = (patch: Partial<VoiceSnapshot>) => { state = { ...state, ...patch }; onUpdate?.(state); return state; };
  const out = createCaptionedSpeechOut(speechOut, { muted, onCaption: (line) => emit({ captions: [...state.captions, line] }) });

  async function say(line: string, phase: VoicePhase = 'idle') {
    emit({ phase: 'speaking' }); await out.speak(line); return emit({ phase });
  }
  async function failApi(error: ApiError, fallback: string) {
    const phase: VoicePhase = error.kind === 'offline' ? 'offline' : 'error';
    const line = phase === 'offline' ? "You're offline. Your progress stays on this phone." : fallback;
    emit({ error: line }); return say(line, phase);
  }
  async function listenOnce() {
    emit({ phase: 'listening' });
    const res = await speechIn.listen();
    if (res.ok) return res.transcript;
    const line = listenErrorLine(res.error);
    emit({ error: line }); await say(line, res.error === 'offline' ? 'offline' : 'error');
    return null;
  }

  async function startTopRift() {
    const res = await provider.getQuestBoard();
    if (!res.ok) return failApi(res.error, "The quest board didn't load. Nothing was lost.");
    const rift = res.value.rifts[0];
    if (!rift) return say('No Rifts waiting. Add one from the board.', 'empty');
    keys.accept = keys.proof = keys.appeal = undefined;
    emit({ activeRift: rift, accepted: false, recallStep: 0, answers: [], lastProofId: undefined, lastVerdict: undefined, error: undefined });
    return say(riftPrompt(rift));
  }

  async function acceptActive() {
    if (!state.activeRift) return startTopRift();
    keys.accept ??= newKey();
    const res = await provider.acceptRift(state.activeRift.id, keys.accept);
    if (!res.ok) return failApi(res.error, "That didn't start. Try again.");
    emit({ accepted: true });
    return say("Rift accepted. Say recall when you're ready to prove it.");
  }

  type RecallTurn = { answer: string } | { retry: true } | { done: VoiceSnapshot };
  async function recallTurn(question: string, step: 1 | 2): Promise<RecallTurn> {
    emit({ recallStep: step }); await say(question); if (stopped) return { done: state };
    const heard = await listenOnce(); if (stopped || heard === null) return { done: state };
    const cmd = parseVoiceCommand(heard, 'ActiveRift');
    if (!heard.trim() || cmd.kind === 'repeat') return { retry: true };
    if (cmd.kind === 'hands_busy' && !cmd.on) { emit({ handsBusy: false }); return { done: await say('Hands-busy mode off.') }; }
    if (cmd.kind === 'stop') return { done: await say('Recall paused.') };
    return { answer: heard.trim() };
  }

  /** The answers, or the snapshot to return when the player paused, stopped or left hands-busy mode. */
  async function collectAnswers(rift: Rift): Promise<string[] | VoiceSnapshot> {
    const questions = recallQuestions(rift), answers: string[] = [];
    for (let i = 0; i < questions.length; i++) {
      const question = questions[i]; if (question === undefined) break;
      const turn = await recallTurn(question, (i + 1) as 1 | 2);
      if ('done' in turn) return turn.done;
      if ('retry' in turn) { i--; continue; }
      answers.push(turn.answer); emit({ answers: [...answers] });
    }
    return answers;
  }

  async function submitRecall(rift: Rift, answers: string[]) {
    const nonceRes = await provider.getProofNonce(rift.id);
    if (!nonceRes.ok) return failApi(nonceRes.error, "Proof couldn't be prepared. Nothing was lost.");
    keys.proof ??= newKey();
    const sub = await provider.submitProof({ riftId: rift.id, kind: 'recall', recallAnswers: answers, nonce: nonceRes.value.value }, keys.proof);
    if (!sub.ok) return failApi(sub.error, "Proof didn't send. Nothing was lost.");
    keys.proof = undefined;
    const verdict = await provider.getVerdict(sub.value.proofId);
    if (!verdict.ok) return failApi(verdict.error, 'Pending verification. Your proof is safe.');
    emit({ lastProofId: sub.value.proofId, lastVerdict: verdict.value });
    return say(verdictSpeech(verdict.value));
  }

  async function proveByRecall() {
    stopped = false; const rift = state.activeRift;
    if (!rift) return say('No active Rift. Say start rift first.', 'empty');
    const answers = await collectAnswers(rift);
    return Array.isArray(answers) ? submitRecall(rift, answers) : answers;
  }

  async function appealLast() {
    if (!state.lastProofId || state.lastVerdict?.status !== 'rejected') return say('Nothing to appeal.');
    keys.appeal ??= newKey();
    const res = await provider.appeal(state.lastProofId, keys.appeal);
    return res.ok ? say(appealSpeech(res.value)) : failApi(res.error, "The appeal didn't send. Try again.");
  }

  type Route = Parameters<typeof parseVoiceCommand>[1];
  type Command = ReturnType<typeof parseVoiceCommand>;
  const currentRoute = (): Route => (state.lastVerdict ? 'Result' : state.accepted ? 'ActiveRift' : state.activeRift ? 'RiftWindow' : 'Home');
  const endsHandsBusy = (cmd: Command) => cmd.kind === 'stop' || (cmd.kind === 'hands_busy' && !cmd.on);
  const startsRecall = (cmd: Command, route: Route) => cmd.kind === 'recall' || (cmd.kind === 'primary' && route === 'ActiveRift');
  const hintFor = (cmd: Command) => (cmd.kind === 'unknown' ? cmd.hint : 'Say accept, recall, or stop.');

  /** Acts on one hands-busy command; false ends the loop. */
  async function handsBusyTurn(cmd: Command, route: Route): Promise<boolean> {
    if (endsHandsBusy(cmd)) { emit({ handsBusy: false }); await say('Hands-busy mode off.'); return false; }
    if (cmd.kind === 'repeat') { await say(state.captions.at(-1) ?? 'Nothing to repeat.'); return true; }
    if (cmd.kind === 'primary' && route === 'RiftWindow') { await acceptActive(); return true; }
    // Keep listening after a rejected verdict, so the player can say appeal.
    if (startsRecall(cmd, route)) { await proveByRecall(); return !stopped && state.lastVerdict?.status === 'rejected'; }
    if (cmd.kind === 'appeal') { await appealLast(); return false; }
    await say(hintFor(cmd));
    return true;
  }

  async function runHandsBusy(maxTurns = 8) {
    stopped = false; emit({ handsBusy: true }); await startTopRift();
    if (stopped || state.phase !== 'idle') return emit({ handsBusy: false });
    for (let turn = 0; turn < maxTurns && state.handsBusy && !stopped; turn++) {
      const heard = await listenOnce();
      if (stopped || heard === null) break;
      const route = currentRoute();
      if (!(await handsBusyTurn(parseVoiceCommand(heard, route), route))) break;
    }
    return emit({ handsBusy: false });
  }

  return {
    snapshot: () => state,
    setHandsBusy: (on: boolean) => { emit({ handsBusy: on }); return say(on ? 'Hands-busy mode on.' : 'Hands-busy mode off.'); },
    startTopRift, acceptActive, proveByRecall, appealLast, runHandsBusy,
    stop() { stopped = true; speechIn.stop(); out.stop(); emit({ handsBusy: false, phase: 'idle' }); },
  };
}
