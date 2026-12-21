import { nextTutorialStep, tutorial } from '../flow/onboardingSteps.ts';
import { destination, type Params } from '../navigation/linking.ts';
import { route, type RouteName } from '../navigation/routes.ts';

// Voice command router (E7.R2, E16.R3): every screen's primary action is reachable by
// speaking its label, a short alias, or "next"/"go", plus global Keeper commands.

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
  Household: ['claim', 'my turn'],
  RotaWeek: ['swap', 'claim'],
  Invite: ['join'],
  SpotCheck: ['approve', 'yes'],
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
];

export function normalizeUtterance(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').trim().replace(/\s+/g, ' ');
}

function activePrimary(current: RouteName, ctx?: VoiceContext) {
  if (current === 'Tutorial' && ctx?.tutorialStep !== undefined) {
    const step = tutorial[ctx.tutorialStep];
    if (!step) return undefined;
    const nextStep = nextTutorialStep(ctx.tutorialStep);
    return { label: step.action, next: nextStep === undefined ? ('Home' as RouteName) : undefined, nextParams: undefined, nextTutorialStep: nextStep };
  }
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
