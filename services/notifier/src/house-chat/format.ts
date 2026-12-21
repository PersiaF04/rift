// Keeper house-chat message formatter (E6.R6): text-only, never proof images.
export type FormattedHouseChatMessage = { householdId: string; text: string };

const IMAGE_DATA_RE = /data:image\/[a-z0-9.+-]+;base64,/i;
const str = (v: unknown): string | null =>
  typeof v === 'string' && v.trim().length > 0 && !IMAGE_DATA_RE.test(v) ? v.trim() : null;
const asObj = (v: unknown): Record<string, unknown> | null =>
  v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

export function formatHouseChatEvent(type: string, payload: unknown): FormattedHouseChatMessage | null {
  const p = asObj(payload);
  const householdId = p ? str(p.householdId) : null;
  if (!p || !householdId) return null;

  if (type === 'rota.published') {
    const week = str(p.week);
    if (!week || !Array.isArray(p.turns) || p.turns.length === 0) return null;
    const lines = p.turns.map((item) => {
      const t = asObj(item);
      const day = t ? str(t.day) : null, member = t ? str(t.member) : null, chore = t ? str(t.chore) : null;
      return day && member && chore ? `${day}: ${member} — ${chore}` : null;
    });
    return lines.some((l) => l === null) ? null : { householdId, text: `Rota set for ${week}.\n${lines.join('\n')}` };
  }

  if (type === 'rota.turn') {
    const day = str(p.day), member = str(p.member), chore = str(p.chore);
    const status = p.status === undefined ? 'due' : str(p.status);
    if (!day || !member || !chore || (status !== 'due' && status !== 'claimed' && status !== 'swapped')) return null;
    return { householdId, text: `${member}: ${chore} (${day}) is ${status}.` };
  }

  if (type === 'proof.judged') {
    const member = str(p.member), chore = str(p.chore), verdict = str(p.verdict);
    if (!member || !chore || !verdict) return null;
    if (verdict === 'approved') {
      const xp = typeof p.xp === 'number' && Number.isFinite(p.xp) && p.xp >= 0 ? ` (+${p.xp} XP)` : '';
      return { householdId, text: `${member} cleared ${chore}${xp}.` };
    }
    if (verdict === 'rejected') return { householdId, text: `${member}'s ${chore} was rejected. Appeal is open.` };
    if (verdict === 'pending') return { householdId, text: `${member}'s ${chore} is pending verification.` };
  }

  return null;
}
