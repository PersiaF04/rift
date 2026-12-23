import { nextTutorialStep, tutorial } from '../flow/onboardingSteps.ts';
import { destination, type Params } from '../navigation/linking.ts';
import { route, routes, type RouteName } from '../navigation/routes.ts';

// Voice command router and matcher for E7.R2 & E16.R3: every route's primary action is
// reachable by voice, plus global Keeper commands and confidence/confirmation gating.

export type VoiceContext = { page?: number; tutorialStep?: number };
export type VoiceCommand =
  | { kind: 'primary'; route: RouteName; label: string; next?: RouteName; nextParams?: Params; nextTutorialStep?: number }
  | { kind: 'recall' } | { kind: 'appeal' } | { kind: 'hands_busy'; on: boolean }
  | { kind: 'navigate'; target: RouteName } | { kind: 'repeat' } | { kind: 'help' } | { kind: 'stop' }
  | { kind: 'unknown'; heard: string; hint: string };

const primaryAliases: Record<RouteName, readonly string[]> = {
  Welcome: ['begin', 'play'],
  Tutorial: ['quest board', 'open board'],
  CameraPriming: ['allow', 'camera'],
  Lens: ['open rift', 'scan', 'start rift'],
  RiftWindow: ['accept rift', 'start rift', 'take it'],
  ActiveRift: ['capture', 'prove', 'done'],
  ProofCapture: ['seal', 'submit', 'send proof'],
  Judging: ['result', 'check result'],
  Result: ['done', 'finish'],
  RankUp: ['done', 'finish'],
  Home: ['open rift', 'start rift', 'top rift'],
  Status: ['rank trial', 'begin trial'],
  RankTrial: ['begin', 'start trial', 'resume trial'],
  Household: ['claim', 'my turn'],
  RotaWeek: ['swap', 'claim'],
  Invite: ['join'],
  SpotCheck: ['approve', 'yes'],
  Friends: ['start duel', 'challenge friend', 'duel'],
  ProfileSetup: ['save', 'save my profile'],
  Settings: ['toggle sound', 'mute', 'unmute'],
  Privacy: ['export', 'export my data'],
  KeeperSettings: ['save', 'save settings'],
  Ledger: ['share ledger', 'share my ledger'],
  LinkedServices: ['connect service', 'link service'],
  Inbox: ['open notification', 'open inbox', 'open appeal', 'open result'],
  NotificationSettings: ['save', 'save notification settings'],
  Paywall: ['trial', 'start my trial'],
  EchoGallery: ['echo', 'show an echo'],
  SignIn: ['sign in', 'use passkey'],
  AccountClaim: ['save account', 'keep my progress'],
  ReportProblem: ['send report', 'submit report'],
  QuestLibrary: ['add to board', 'add this quest'],
  QuestEditor: ['save', 'save my quest'],
};

const genericPrimary = new Set(['next', 'go', 'do it']);

const globalRules: readonly [RegExp, () => VoiceCommand][] = [
  [/^(hands busy( on)?|enable hands busy|start hands busy)$/, () => ({ kind: 'hands_busy', on: true })],
  [/^(hands busy off|disable hands busy|exit hands busy)$/, () => ({ kind: 'hands_busy', on: false })],
  [/^(stop|pause|cancel|quiet)$/, () => ({ kind: 'stop' })],
  [/^(repeat|say again|what)$/, () => ({ kind: 'repeat' })],
  [/^(help|commands|what can i say)$/, () => ({ kind: 'help' })],
  [/^(appeal|send appeal|challenge)$/, () => ({ kind: 'appeal' })],
  [/^(recall|prove by recall|start recall|voice proof)$/, () => ({ kind: 'recall' })],
  [/^(home|go home|quests)$/, () => ({ kind: 'navigate', target: 'Home' })],
  [/^(status|my rank|my stats)$/, () => ({ kind: 'navigate', target: 'Status' })],
  [/^(household|my house|rota)$/, () => ({ kind: 'navigate', target: 'Household' })],
  [/^(friends|leaderboard|duels)$/, () => ({ kind: 'navigate', target: 'Friends' })],
  [/^(settings|preferences|sound settings)$/, () => ({ kind: 'navigate', target: 'Settings' })],
];

export function normalizeUtterance(text: string): string {
  return text.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9\s]+/g, ' ').trim().replace(/\s+/g, ' ');
}

/** The tutorial's primary is the current step's action; finishing the last step goes Home. */
function tutorialPrimary(stepIndex: number) {
  const step = tutorial[stepIndex];
  if (!step) return undefined;
  const nextStep = nextTutorialStep(stepIndex);
  return { label: step.action, next: nextStep === undefined ? ('Home' as RouteName) : undefined, nextParams: undefined, nextTutorialStep: nextStep };
}

function activePrimary(current: RouteName, ctx?: VoiceContext) {
  if (current === 'Tutorial' && ctx?.tutorialStep !== undefined) return tutorialPrimary(ctx.tutorialStep);
  const { primary } = route(current);
  if (!primary) return undefined;
  const dest = destination(current, ctx?.page ? { page: ctx.page } : undefined);
  return { label: primary.label, next: dest?.name, nextParams: dest?.params, nextTutorialStep: undefined };
}

export function voicePhrasesFor(name: RouteName, ctx?: VoiceContext): readonly string[] {
  const primary = activePrimary(name, ctx);
  if (!primary) return [];
  const aliases = primary.nextTutorialStep !== undefined ? [] : primaryAliases[name];
  return [normalizeUtterance(primary.label), ...aliases];
}

export function parseVoiceCommand(utterance: string, current: RouteName, ctx?: VoiceContext): VoiceCommand {
  const heard = normalizeUtterance(utterance);
  const primary = activePrimary(current, ctx);
  const primaryMatch = primary && (voicePhrasesFor(current, ctx).includes(heard) || genericPrimary.has(heard));
  if (primaryMatch) return { kind: 'primary', route: current, ...primary };
  for (const [pattern, make] of globalRules) if (pattern.test(heard)) return make();
  const hint = primary ? `Say "${primary.label}" or "help".` : 'Say "home" or "help".';
  return { kind: 'unknown', heard, hint };
}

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

const normalize = normalizeUtterance;

const PAUSE_TRIGGERS = ['stop listening', 'pause voice', 'stop voice', 'mute voice'];
const READ_RESULT_TRIGGERS = ['read result', 'whats the verdict', 'hear result', 'read verdict'];
const APPEAL_TRIGGERS = ['appeal', 'appeal this result', 'appeal rejection'];
export const CONFIRM_PRIMARY = new Set<RouteName>(['ProofCapture', 'Household', 'RotaWeek', 'SpotCheck', 'Paywall', 'ReportProblem']);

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
  RankTrial: ['begin trial', 'start trial', 'resume trial'],
  Household: ['claim my turn', 'claim chore'],
  RotaWeek: ['swap or claim', 'swap turn', 'claim slot'],
  Invite: ['join house', 'join the house'],
  SpotCheck: ['confirm', 'looks done'],
  EchoGallery: ['open an echo', 'open echo'],
  Friends: ['challenge to a duel', 'start duel', 'challenge friend'],
  ProfileSetup: ['save profile', 'save my profile'],
  Settings: ['system sounds', 'toggle sound', 'mute'],
  Privacy: ['privacy', 'open privacy', 'my data'],
  KeeperSettings: ['save', 'save settings', 'save keeper settings'],
  Ledger: ['share the ledger', 'share my ledger'],
  LinkedServices: ['connect service', 'link service'],
  Inbox: ['open', 'open notification', 'open inbox', 'open appeal', 'open result'],
  NotificationSettings: ['save', 'save settings', 'save notification settings'],
  Paywall: ['start trial', 'subscribe'],
  SignIn: ['sign in', 'use passkey', 'continue with passkey'],
  AccountClaim: ['save account', 'keep my progress', 'save with passkey'],
  ReportProblem: ['send report', 'submit report'],
  QuestLibrary: ['add quest', 'add this quest'],
  QuestEditor: ['save quest', 'save my quest'],
};

export function triggersFor(name: RouteName): readonly string[] {
  const primary = route(name).primary;
  if (!primary) return [];
  return [...new Set([normalize(primary.label), ...ROUTE_TRIGGERS[name].map(normalize)])];
}

export const primaryRoutes = (): readonly RouteName[] => routes.filter((r) => r.primary).map((r) => r.name);

const hits = (text: string, phrases: readonly string[]) =>
  phrases.some((p) => text === p || text.includes(p));

type Candidate = { action: VoiceAction; label: string; mustConfirm: boolean };

/** Every action on this screen whose triggers the text hits; more than one means the command is ambiguous. */
function candidateActions(name: RouteName, text: string): Candidate[] {
  const matched: Candidate[] = [];
  const primary = route(name).primary;
  if (primary && hits(text, triggersFor(name))) matched.push({ action: 'primary', label: primary.label, mustConfirm: CONFIRM_PRIMARY.has(name) });
  if (name !== 'Result') return matched;
  if (hits(text, READ_RESULT_TRIGGERS)) matched.push({ action: 'read_result', label: 'Read result', mustConfirm: false });
  if (hits(text, APPEAL_TRIGGERS)) matched.push({ action: 'appeal', label: 'Appeal', mustConfirm: true });
  return matched;
}

export function matchVoiceCommand(name: RouteName, transcript: string, confidence: number): CommandMatch {
  const text = normalize(transcript);
  if (confidence < NOISY_BELOW) return { kind: 'noisy', confidence };
  if (!text) return { kind: 'unmatched', transcript };
  if (hits(text, PAUSE_TRIGGERS)) return { kind: 'execute', action: 'pause', label: 'Stop listening' };

  const matched = candidateActions(name, text);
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
