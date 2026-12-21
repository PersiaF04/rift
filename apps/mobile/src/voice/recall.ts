import type { AppealReceipt, Rift, Verdict } from '../api/types.ts';
import type { ListenError } from './ports.ts';

// Blunt, short, second-person Keeper lines for voice-first play (E7.R1, E7.R2, E5.R3).
export const riftPrompt = (r: Rift) =>
  `Rift open: ${r.title}. Effort ${r.effort} of 3. About ${r.xpPreview} XP. Say accept to start.`;
export const recallQuestions = (r: Rift): readonly [string, string] => [
  `Recall 1 of 2 for ${r.title}: what changed?`,
  'Recall 2 of 2: what is still left, if anything?',
];
export function verdictSpeech(v: Verdict): string {
  if (v.status === 'approved') return `Proof sealed. ${v.xpAwarded} XP awarded.${v.rankUp ? ` Rank up. You are now Rank ${v.rankUp}.` : ''}`;
  if (v.status === 'rejected') return `Proof rejected. ${v.reason} ${v.appealId ? `Appeal ${v.appealId} is open.` : 'Say appeal to challenge it.'}`;
  return `Pending verification. Your proof is safe.${v.estimateSeconds ? ` About ${v.estimateSeconds} seconds.` : ''}`;
}
export const appealSpeech = (r: AppealReceipt) => `Appeal ${r.appealId} sent. Your proof stays safe.`;
const micErrors: Record<ListenError, string> = {
  denied: 'Microphone is off. Tap the screen to play without voice.',
  unavailable: 'Voice input is unavailable on this device. Tap the screen instead.',
  timeout: 'No voice heard. Say a command or tap to continue.',
  offline: 'Voice needs a connection here. Your progress stays on this phone.',
};
export const listenErrorLine = (error: ListenError): string => micErrors[error];
