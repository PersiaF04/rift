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

/** The trigger table accepts phrases the alias table lacks; resolve a trigger match to the same command. */
function commandFromMatch(match: ReturnType<typeof matchVoiceCommand>, current: RouteName, ctx?: VoiceContext): VoiceCommand | null {
  if (match.kind !== 'execute' && match.kind !== 'confirm') return null;
  if (match.action === 'pause') return { kind: 'stop' };
  if (match.action === 'read_result') return { kind: 'repeat' };
  if (match.action === 'appeal') return { kind: 'appeal' };
  return parseVoiceCommand(match.label, current, ctx);
}

/** Actions ask first when confidence is middling, when they are irreversible (appeal), or when the screen's primary is. */
function mustConfirm(command: VoiceCommand, confidence: number, current: RouteName): boolean {
  if (!isAction(command)) return false;
  return confidence < CONFIRM_BELOW || command.kind === 'appeal' || (command.kind === 'primary' && CONFIRM_PRIMARY.has(current));
}

export function routeVoice(current: RouteName, outcome: RecognitionOutcome, ctx?: VoiceContext): VoiceDecision {
  if (outcome.kind === 'noisy') return { kind: 'noisy', line: NOISY_LINE };
  if (outcome.kind !== 'heard') return { kind: 'retry', reason: outcome.kind, line: RETRY_LINES[outcome.kind] };
  const { transcript, confidence } = outcome;
  const match = matchVoiceCommand(current, transcript, confidence);
  if (match.kind === 'noisy') return { kind: 'noisy', line: NOISY_LINE };
  const parsed = parseVoiceCommand(transcript, current, ctx);
  const command = parsed.kind === 'unknown' ? (commandFromMatch(match, current, ctx) ?? parsed) : parsed;
  if (command.kind === 'unknown') return { kind: 'unknown', line: command.hint };
  return mustConfirm(command, confidence, current)
    ? { kind: 'confirm', command, prompt: `Did you say ${askFor(command)}? Say yes or no.` }
    : { kind: 'execute', command };
}

// Only a clear "yes" confirms; "no", unclear or noisy audio, and a timeout all decline.
export function confirmed(outcome: RecognitionOutcome): boolean {
  return outcome.kind === 'heard' && outcome.confidence >= CONFIRM_BELOW && matchConfirmation(outcome.transcript) === 'yes';
}
