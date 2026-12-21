import { route, type RouteName } from '../navigation/routes.ts';

// Voice command router (E7.R2, E16.R3): every screen's primary action is reachable by
// speaking its label, a short alias, or "next"/"go", plus global Keeper commands.

export type VoiceCommand =
  | { kind: 'primary'; route: RouteName; label: string; next?: RouteName }
  | { kind: 'recall' }
  | { kind: 'appeal' }
  | { kind: 'hands_busy'; on: boolean }
  | { kind: 'navigate'; target: RouteName }
  | { kind: 'repeat' }
  | { kind: 'help' }
  | { kind: 'stop' }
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

export function voicePhrasesFor(name: RouteName): readonly string[] {
  const { primary } = route(name);
  if (!primary) return [];
  return [normalizeUtterance(primary.label), ...primaryAliases[name]];
}

export function parseVoiceCommand(utterance: string, current: RouteName): VoiceCommand {
  const heard = normalizeUtterance(utterance);
  const { primary } = route(current);
  const primaryMatch = primary && (voicePhrasesFor(current).includes(heard) || genericPrimary.has(heard));
  if (primaryMatch) return { kind: 'primary', route: current, label: primary.label, next: primary.next };
  for (const [pattern, make] of globalRules) if (pattern.test(heard)) return make();
  const hint = primary ? `Say "${primary.label}" or "help".` : 'Say "home" or "help".';
  return { kind: 'unknown', heard, hint };
}
