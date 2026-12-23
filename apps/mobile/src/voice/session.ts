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

  async function proveByRecall() {
    stopped = false; const rift = state.activeRift;
    if (!rift) return say('No active Rift. Say start rift first.', 'empty');
    const questions = recallQuestions(rift), answers: string[] = [];
    for (let i = 0; i < questions.length; i++) {
      const question = questions[i]; if (question === undefined) break;
      emit({ recallStep: (i + 1) as 1 | 2 }); await say(question); if (stopped) return state;
      const heard = await listenOnce(); if (stopped || heard === null) return state;
      const cmd = parseVoiceCommand(heard, 'ActiveRift');
      if (!heard.trim() || cmd.kind === 'repeat') { i--; continue; }
      if (cmd.kind === 'hands_busy' && !cmd.on) { emit({ handsBusy: false }); return say('Hands-busy mode off.'); }
      if (cmd.kind === 'stop') return say('Recall paused.');
      answers.push(heard.trim()); emit({ answers: [...answers] });
    }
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

  async function appealLast() {
    if (!state.lastProofId || state.lastVerdict?.status !== 'rejected') return say('Nothing to appeal.');
    keys.appeal ??= newKey();
    const res = await provider.appeal(state.lastProofId, keys.appeal);
    return res.ok ? say(appealSpeech(res.value)) : failApi(res.error, "The appeal didn't send. Try again.");
  }

  async function runHandsBusy(maxTurns = 8) {
    stopped = false; emit({ handsBusy: true }); await startTopRift();
    if (stopped || state.phase !== 'idle') return emit({ handsBusy: false });
    for (let turn = 0; turn < maxTurns && state.handsBusy && !stopped; turn++) {
      const heard = await listenOnce();
      if (stopped || heard === null) break;
      const route = state.lastVerdict ? 'Result' : state.accepted ? 'ActiveRift' : state.activeRift ? 'RiftWindow' : 'Home';
      const cmd = parseVoiceCommand(heard, route);
      if (cmd.kind === 'stop' || (cmd.kind === 'hands_busy' && !cmd.on)) { emit({ handsBusy: false }); await say('Hands-busy mode off.'); break; }
      if (cmd.kind === 'repeat') { await say(state.captions.at(-1) ?? 'Nothing to repeat.'); continue; }
      if (cmd.kind === 'primary' && route === 'RiftWindow') { await acceptActive(); continue; }
      if (cmd.kind === 'recall' || (cmd.kind === 'primary' && route === 'ActiveRift')) { await proveByRecall(); if (stopped || state.lastVerdict?.status !== 'rejected') break; continue; }
      if (cmd.kind === 'appeal') { await appealLast(); break; }
      await say(cmd.kind === 'unknown' ? cmd.hint : 'Say accept, recall, or stop.');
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
