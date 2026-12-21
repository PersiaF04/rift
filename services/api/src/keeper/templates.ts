export type SlotSpec = { kind: 'data' | 'model'; maxLength?: number };
export type KeeperFacts = Readonly<Record<string, string | number>>;
export type KeeperTemplate = { id: string; plain: string; templated: string; slots: Readonly<Record<string, SlotSpec>> };

const DATA: SlotSpec = { kind: 'data' };
const NOTE: SlotSpec = { kind: 'model', maxLength: 80 };
const withNote = (id: string, plain: string, dataKeys: readonly string[]): KeeperTemplate => ({
  id,
  plain,
  templated: `${plain} {{note}}`,
  slots: { ...Object.fromEntries(dataKeys.map((k) => [k, DATA])), note: NOTE },
});

export const KEEPER_TEMPLATES = {
  rift_opened: withNote('rift_opened', 'A Rift has opened. {{task}}. Rank {{rank}}. {{xp}} XP.', ['task', 'rank', 'xp']),
  proof_sealed: withNote('proof_sealed', 'Proof sealed for {{task}}. +{{xp}} XP.', ['task', 'xp']),
  rank_up: withNote('rank_up', 'Rank {{rank}} reached.', ['rank']),
  rota_turn: withNote('rota_turn', 'Your turn on the rota: {{task}}.', ['task']),
  rest_day: { id: 'rest_day', plain: 'Rest day logged. +{{xp}} XP.', templated: 'Rest day logged. +{{xp}} XP.', slots: { xp: DATA } },
} as const satisfies Record<string, KeeperTemplate>;

export const interpolate = (pattern: string, values: KeeperFacts): string =>
  pattern.replace(/\{\{(\w+)\}\}/g, (_, k: string) => (Object.hasOwn(values, k) ? String(values[k]) : ''));

export function renderPlain(template: KeeperTemplate, facts: KeeperFacts): string {
  const data: Record<string, string | number> = Object.create(null);
  for (const [k, s] of Object.entries(template.slots)) {
    if (s.kind === 'data' && Object.hasOwn(facts, k)) data[k] = facts[k];
  }
  return interpolate(template.plain, data);
}
