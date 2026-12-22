import type { RouteName } from '../navigation/routes.ts';
import { CONFIRM_BELOW, CONFIRM_PRIMARY, matchConfirmation, matchVoiceCommand, parseVoiceCommand, type VoiceCommand, type VoiceContext } from './commands.ts';
import type { RecognitionOutcome } from './ports.ts';

// One decision per utterance (E7.R2, E16.R3): noisy audio never acts, mid-confidence and
// irreversible commands ask first, and every other outcome has a designed spoken reply.
export type VoiceDecision =
  | { kind: 'execute'; command: VoiceCommand }
  | { kind: 'confirm'; command: VoiceCommand; prompt: string }
  | { kind: 'noisy'; line: string }
  | { kind: 'retry'; reason: 'timeout' | 'offline' | 'interrupted'; line: string }
  | { kind: 'unknown'; line: string };

const NOISY_LINE = "Didn't catch that. Say it again.";
const RETRY_LINES = {
  timeout: "I didn't hear anything. Say it again, or say help.",
  offline: "You're offline. Your progress stays on this phone.",
  interrupted: 'Paused.',
} as const;

const isAction = (c: VoiceCommand) => c.kind === 'primary' || c.kind === 'appeal' || c.kind === 'recall';
const askFor = (c: VoiceCommand) => (c.kind === 'primary' ? c.label : c.kind === 'appeal' ? 'Appeal' : 'Recall');

export function routeVoice(current: RouteName, outcome: RecognitionOutcome, ctx?: VoiceContext): VoiceDecision {
  if (outcome.kind === 'noisy') return { kind: 'noisy', line: NOISY_LINE };
  if (outcome.kind !== 'heard') return { kind: 'retry', reason: outcome.kind, line: RETRY_LINES[outcome.kind] };
  const { transcript, confidence } = outcome;
  const match = matchVoiceCommand(current, transcript, confidence);
  if (match.kind === 'noisy') return { kind: 'noisy', line: NOISY_LINE };
  let command = parseVoiceCommand(transcript, current, ctx);
  // The trigger table accepts phrases the alias table lacks; resolve them to the same command.
  if (command.kind === 'unknown' && (match.kind === 'execute' || match.kind === 'confirm')) {
    if (match.action === 'pause') command = { kind: 'stop' };
    else if (match.action === 'read_result') command = { kind: 'repeat' };
    else if (match.action === 'appeal') command = { kind: 'appeal' };
    else command = parseVoiceCommand(match.label, current, ctx);
  }
  if (command.kind === 'unknown') return { kind: 'unknown', line: command.hint };
  const mustAsk = isAction(command) && (confidence < CONFIRM_BELOW || command.kind === 'appeal' || (command.kind === 'primary' && CONFIRM_PRIMARY.has(current)));
  return mustAsk
    ? { kind: 'confirm', command, prompt: `Did you say ${askFor(command)}? Say yes or no.` }
    : { kind: 'execute', command };
}

// Only a clear "yes" confirms; "no", unclear or noisy audio, and a timeout all decline.
export function confirmed(outcome: RecognitionOutcome): boolean {
  return outcome.kind === 'heard' && outcome.confidence >= CONFIRM_BELOW && matchConfirmation(outcome.transcript) === 'yes';
}
