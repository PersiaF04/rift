import type { Echo } from '../api/types.ts';

export type EchoCardView = { id: string; locked: boolean; status: 'Locked' | 'Unlocked'; title: string; subtitle: string };
export type EchoDetailView = { locked: boolean; status: 'Locked' | 'Unlocked'; title: string; hint: string; moments: { id: string; line: string }[]; note?: string };

export const isUnlocked = (echo: Echo) => Boolean(echo.earnedAt);

export function gallerySummary(echoes: readonly Echo[]) {
  const earned = echoes.filter(isUnlocked).length;
  const locked = echoes.length - earned;
  const line = earned === 0
    ? `0 of ${echoes.length} Echoes earned. Follow a hint to unlock your first mark.`
    : `${earned} of ${echoes.length} Echoes earned, ${locked} locked`;
  return { earned, locked, total: echoes.length, line };
}

export function echoCard(echo: Echo): EchoCardView {
  if (!isUnlocked(echo)) return { id: echo.id, locked: true, status: 'Locked', title: echo.name, subtitle: echo.hint };
  const n = echo.moments.length;
  return { id: echo.id, locked: false, status: 'Unlocked', title: echo.name, subtitle: `Earned ${echo.earnedAt!.slice(0, 10)} · ${n} ${n === 1 ? 'moment' : 'moments'}` };
}

export function echoDetail(echo: Echo): EchoDetailView {
  if (!isUnlocked(echo)) {
    return { locked: true, status: 'Locked', title: echo.name, hint: echo.hint, moments: [], note: 'Locked silhouette. Follow the hint to earn this Echo.' };
  }
  const moments = echo.moments.map((m) => ({ id: m.id, line: `${m.at.slice(0, 10)} — ${m.title}` }));
  return { locked: false, status: 'Unlocked', title: echo.name, hint: echo.hint, moments, note: moments.length ? undefined : 'No recorded moments yet.' };
}
