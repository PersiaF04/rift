import { route, routes, type RouteName } from '../navigation/routes.ts';

// Voice command matcher for E7.R2 & E16.R3: every route's primary action is reachable by voice.
// Irreversible actions and mid-confidence transcripts require explicit confirmation; noisy audio never executes.

export const NOISY_BELOW = 0.7;
export const CONFIRM_BELOW = 0.85;

export type VoiceAction = 'primary' | 'pause' | 'read_result' | 'appeal';

export type CommandMatch =
  | { kind: 'execute'; action: VoiceAction; label: string }
  | { kind: 'confirm'; action: VoiceAction; label: string; transcript: string }
  | { kind: 'noisy'; confidence: number }
  | { kind: 'ambiguous'; transcript: string }
  | { kind: 'unmatched'; transcript: string };

const normalize = (s: string) => s.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

const PAUSE_TRIGGERS = ['stop listening', 'pause voice', 'stop voice', 'mute voice'];
const READ_RESULT_TRIGGERS = ['read result', 'whats the verdict', 'hear result', 'read verdict'];
const APPEAL_TRIGGERS = ['appeal', 'appeal this result', 'appeal rejection'];
const CONFIRM_PRIMARY = new Set<RouteName>(['ProofCapture', 'Household', 'RotaWeek', 'SpotCheck']);

const ROUTE_TRIGGERS: Record<RouteName, readonly string[]> = {
  Welcome: ['start', 'begin'],
  Tutorial: ['open the quest board', 'open quest board'],
  CameraPriming: ['allow camera', 'enable camera'],
  Lens: ['open a rift here', 'open rift here', 'scan room'],
  RiftWindow: ['accept', 'take this rift'],
  ActiveRift: ['capture proof', 'ready to prove'],
  ProofCapture: ['seal proof', 'submit proof'],
  Judging: ['see the result', 'see result'],
  Result: ['continue', 'next'],
  RankUp: ['continue', 'next'],
  Home: ['open the top rift', 'open top rift', 'start rift'],
  Status: ['start rank trial', 'rank trial'],
  Household: ['claim my turn', 'claim chore'],
  RotaWeek: ['swap or claim', 'swap turn', 'claim slot'],
  Invite: ['join house', 'join the house'],
  SpotCheck: ['confirm', 'looks done'],
  Ledger: ['share', 'share ledger', 'share weekly ledger'],
  Friends: ['challenge to a duel', 'start duel', 'challenge friend'],
  Inbox: ['open', 'open notification', 'open inbox'],
  NotificationSettings: ['save', 'save settings', 'save notification settings'],
};

export function triggersFor(name: RouteName): readonly string[] {
  const primary = route(name).primary;
  if (!primary) return [];
  return [...new Set([normalize(primary.label), ...ROUTE_TRIGGERS[name].map(normalize)])];
}

export const primaryRoutes = (): readonly RouteName[] => routes.filter((r) => r.primary).map((r) => r.name);

const hits = (text: string, phrases: readonly string[]) =>
  phrases.some((p) => text === p || text.includes(p));

export function matchVoiceCommand(name: RouteName, transcript: string, confidence: number): CommandMatch {
  const text = normalize(transcript);
  if (confidence < NOISY_BELOW) return { kind: 'noisy', confidence };
  if (!text) return { kind: 'unmatched', transcript };
  if (hits(text, PAUSE_TRIGGERS)) return { kind: 'execute', action: 'pause', label: 'Stop listening' };

  const matched: { action: VoiceAction; label: string; mustConfirm: boolean }[] = [];
  const primary = route(name).primary;
  if (primary && hits(text, triggersFor(name))) {
    matched.push({ action: 'primary', label: primary.label, mustConfirm: CONFIRM_PRIMARY.has(name) });
  }
  if (name === 'Result' && hits(text, READ_RESULT_TRIGGERS)) {
    matched.push({ action: 'read_result', label: 'Read result', mustConfirm: false });
  }
  if (name === 'Result' && hits(text, APPEAL_TRIGGERS)) {
    matched.push({ action: 'appeal', label: 'Appeal', mustConfirm: true });
  }
  if (matched.length > 1) return { kind: 'ambiguous', transcript };
  if (matched.length === 0) return { kind: 'unmatched', transcript };
  const [one] = matched;
  return one.mustConfirm || confidence < CONFIRM_BELOW
    ? { kind: 'confirm', action: one.action, label: one.label, transcript }
    : { kind: 'execute', action: one.action, label: one.label };
}

export function matchConfirmation(transcript: string): 'yes' | 'no' | 'unknown' {
  const text = normalize(transcript);
  if (['yes', 'yeah', 'confirm', 'do it', 'send it'].includes(text)) return 'yes';
  if (['no', 'nope', 'cancel', 'stop', 'never mind'].includes(text)) return 'no';
  return 'unknown';
}
