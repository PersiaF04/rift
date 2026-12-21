import type { RouteName } from '../navigation/routes.ts';
import { matchConfirmation, matchVoiceCommand, type VoiceAction } from './commands.ts';
import type { MicPermission, RecognitionOutcome, VoicePort } from './ports.ts';

// Pure hands-busy reducer (E7.R2, E16.R2, E16.R3): caps noisy-room retries at 2,
// confirms commit actions, and keeps captions visible even when muted.
export const MAX_NOISY_RETRIES = 2;
export type HandsBusyPhase = 'idle' | 'priming' | 'listening' | 'confirming' | 'paused' | 'denied' | 'restricted' | 'offline' | 'error';
export type HandsBusyState = {
  phase: HandsBusyPhase; caption: string; noisyCount: number; muted: boolean;
  pending?: { action: VoiceAction; label: string; transcript: string };
};

export const initialHandsBusy = (muted = false): HandsBusyState => (
  { phase: 'idle', caption: 'Hands-busy voice is off. Tap to speak or use any button.', noisyCount: 0, muted }
);

export function fromPermission(perm: MicPermission, muted = false): HandsBusyState {
  switch (perm) {
    case 'undetermined': return { phase: 'priming', caption: 'Allow mic and speech for hands-busy play, or play by touch.', noisyCount: 0, muted };
    case 'granted': return { phase: 'listening', caption: 'Listening. Say the primary action or "Stop listening".', noisyCount: 0, muted };
    case 'denied': return { phase: 'denied', caption: 'Voice is off. Tap any button or enable mic in Settings.', noisyCount: 0, muted };
    case 'restricted': return { phase: 'restricted', caption: 'Voice is restricted on this device. Touch controls are active.', noisyCount: 0, muted };
    case 'revoked': return { phase: 'denied', caption: 'Mic access paused. Your progress is safe; use touch controls.', noisyCount: 0, muted };
  }
}

export function applyOutcome(state: HandsBusyState, routeName: RouteName, outcome: RecognitionOutcome): { state: HandsBusyState; execute?: VoiceAction } {
  const base = { ...state, pending: undefined };
  if (outcome.kind === 'offline') return { state: { ...base, phase: 'offline', caption: 'Voice recognition is offline. Touch controls work as usual.' } };
  if (outcome.kind === 'interrupted') return { state: { ...base, phase: 'paused', caption: 'Voice paused for another app. Tap to resume or use buttons.' } };
  if (outcome.kind === 'timeout') return { state: { ...base, phase: 'paused', caption: "Didn't catch anything. Tap to listen again or use the button." } };
  if (outcome.kind === 'noisy') return onNoisy(state);

  if (state.phase === 'confirming' && state.pending) {
    const reply = matchConfirmation(outcome.transcript);
    if (reply === 'yes') return { state: { ...base, phase: 'listening', noisyCount: 0, caption: `Confirmed: ${state.pending.label}.` }, execute: state.pending.action };
    if (reply === 'no') return { state: { ...base, phase: 'listening', noisyCount: 0, caption: 'Cancelled. Nothing was sent.' } };
    return { state: { ...state, caption: `Say yes to ${state.pending.label}, or cancel.` } };
  }

  const m = matchVoiceCommand(routeName, outcome.transcript, outcome.confidence);
  if (m.kind === 'noisy') return onNoisy(state);
  if (m.kind === 'execute') {
    if (m.action === 'pause') return { state: { ...base, phase: 'paused', noisyCount: 0, caption: 'Voice paused. Tap any button or resume voice.' }, execute: 'pause' };
    return { state: { ...base, phase: 'listening', noisyCount: 0, caption: `Running: ${m.label}.` }, execute: m.action };
  }
  if (m.kind === 'confirm') {
    return { state: { ...base, phase: 'confirming', noisyCount: 0, pending: { action: m.action, label: m.label, transcript: m.transcript }, caption: `Heard "${m.transcript}". Say yes to ${m.label}, or tap the button.` } };
  }
  return { state: { ...base, phase: 'listening', caption: `Heard "${outcome.transcript}". Repeat the action or tap the button.` } };
}

function onNoisy(state: HandsBusyState): { state: HandsBusyState } {
  const next = state.noisyCount + 1;
  return next >= MAX_NOISY_RETRIES
    ? { state: { ...state, phase: 'paused', noisyCount: next, pending: undefined, caption: 'Too noisy to hear you. Voice paused; tap the button below.' } }
    : { state: { ...state, phase: 'listening', noisyCount: next, pending: undefined, caption: 'Too noisy to hear you. Repeat or tap the button below.' } };
}

export async function sayCaption(voice: Pick<VoicePort, 'speak'>, state: HandsBusyState, text: string): Promise<HandsBusyState> {
  if (!state.muted) await voice.speak(text);
  return { ...state, caption: text };
}
