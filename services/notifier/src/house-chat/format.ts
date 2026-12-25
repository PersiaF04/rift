// Keeper house-chat message formatter (E6.R6): text-only, never proof images.
export type FormattedHouseChatMessage = { householdId: string; text: string };

const IMAGE_DATA_RE = /data:image\/[a-z0-9.+-]+;base64,/i;
const str = (v: unknown): string | null =>
  typeof v === 'string' && v.trim().length > 0 && !IMAGE_DATA_RE.test(v) ? v.trim() : null;
const asObj = (v: unknown): Record<string, unknown> | null =>
  v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

type Fields = Record<string, unknown>;

function rotaLine(item: unknown): string | null {
  const t = asObj(item);
  const day = t ? str(t.day) : null, member = t ? str(t.member) : null, chore = t ? str(t.chore) : null;
  return day && member && chore ? `${day}: ${member} — ${chore}` : null;
}

function formatRotaPublished(p: Fields): string | null {
  const week = str(p.week);
  if (!week || !Array.isArray(p.turns) || p.turns.length === 0) return null;
  const lines = p.turns.map(rotaLine);
  return lines.some((l) => l === null) ? null : `Rota set for ${week}.\n${lines.join('\n')}`;
}

const TURN_STATUSES = new Set(['due', 'claimed', 'swapped']);

function formatRotaTurn(p: Fields): string | null {
  const day = str(p.day), member = str(p.member), chore = str(p.chore);
  const status = p.status === undefined ? 'due' : str(p.status);
  if (!day || !member || !chore || !status || !TURN_STATUSES.has(status)) return null;
  return `${member}: ${chore} (${day}) is ${status}.`;
}

function xpSuffix(xp: unknown): string {
  return typeof xp === 'number' && Number.isFinite(xp) && xp >= 0 ? ` (+${xp} XP)` : '';
}

function formatProofJudged(p: Fields): string | null {
  const member = str(p.member), chore = str(p.chore), verdict = str(p.verdict);
  if (!member || !chore) return null;
  if (verdict === 'approved') return `${member} cleared ${chore}${xpSuffix(p.xp)}.`;
  if (verdict === 'rejected') return `${member}'s ${chore} was rejected. Appeal is open.`;
  if (verdict === 'pending') return `${member}'s ${chore} is pending verification.`;
  return null;
}

const FORMATTERS: Readonly<Record<string, (p: Fields) => string | null>> = {
  'rota.published': formatRotaPublished,
  'rota.turn': formatRotaTurn,
  'proof.judged': formatProofJudged,
};

export function formatHouseChatEvent(type: string, payload: unknown): FormattedHouseChatMessage | null {
  const p = asObj(payload);
  const householdId = p ? str(p.householdId) : null;
  const format = Object.hasOwn(FORMATTERS, type) ? FORMATTERS[type] : undefined;
  if (!p || !householdId || !format) return null;
  const text = format(p);
  return text === null ? null : { householdId, text };
}
