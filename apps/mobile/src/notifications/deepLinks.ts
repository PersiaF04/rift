import type { NotificationKind, NotificationSettings, NotificationTarget, QuietHours, Rank } from '../api/types.ts';

export const notificationKinds: readonly { kind: NotificationKind; label: string }[] = [
  { kind: 'rota_turn', label: 'Rota turn' },
  { kind: 'rift_waiting', label: 'Rift waiting' },
  { kind: 'proof_judged', label: 'Proof judged' },
  { kind: 'appeal_outcome', label: 'Appeal outcome' },
  { kind: 'rank_up', label: 'Rank up' },
  { kind: 'ledger_ready', label: 'Ledger ready' },
  { kind: 'duel_result', label: 'Duel result' },
  { kind: 'spot_check', label: 'Spot-check' },
];

export type TargetRouteName = 'RotaWeek' | 'RiftWindow' | 'Result' | 'RankUp' | 'Ledger' | 'Friends' | 'SpotCheck';
export type DeepLinkDestination = { name: TargetRouteName; params: Record<string, string | number> };

const ranks = new Set<Rank>(['E', 'D', 'C', 'B', 'A', 'S']);
const validId = (v: string | null | undefined): v is string => !!v && /^[A-Za-z0-9._-]+$/.test(v);
const routePaths: Record<TargetRouteName, string> = {
  RotaWeek: 'rota-week', RiftWindow: 'rift-window', Result: 'result', RankUp: 'rank-up', Ledger: 'ledger', Friends: 'friends', SpotCheck: 'spot-check',
};

export function routeForTarget(t: NotificationTarget): DeepLinkDestination {
  switch (t.kind) {
    case 'rota_turn': return { name: 'RotaWeek', params: t.day === undefined ? { householdId: t.householdId } : { householdId: t.householdId, day: t.day } };
    case 'rift_waiting': return { name: 'RiftWindow', params: { riftId: t.riftId } };
    case 'proof_judged': return { name: 'Result', params: { proofId: t.proofId } };
    case 'appeal_outcome': return { name: 'Result', params: { proofId: t.proofId, appealId: t.appealId } };
    case 'rank_up': return { name: 'RankUp', params: { rank: t.rank } };
    case 'ledger_ready': return { name: 'Ledger', params: { ledgerId: t.ledgerId } };
    case 'duel_result': return { name: 'Friends', params: { duelId: t.duelId } };
    case 'spot_check': return { name: 'SpotCheck', params: { householdId: t.householdId } };
  }
}

export function deepLinkFor(target: NotificationTarget): string {
  const { name, params } = routeForTarget(target);
  return `rift://${routePaths[name]}?${new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))}`;
}

type LinkParts = {
  segs: string[];
  q: (key: string) => string | null;
  /** The id from the path, or from the query unless the host is the short form, which only takes a path id. */
  id: (short: string, key: string) => string | null | undefined;
};
type HostParser = (link: LinkParts) => DeepLinkDestination | null;

const parseRift: HostParser = ({ id }) => { const riftId = id('rift', 'riftId'); return validId(riftId) ? { name: 'RiftWindow', params: { riftId } } : null; };
function parseResult({ id, q }: LinkParts): DeepLinkDestination | null {
  const proofId = id('proof', 'proofId'), appealId = q('appealId');
  return validId(proofId) && (!appealId || validId(appealId)) ? { name: 'Result', params: appealId ? { proofId, appealId } : { proofId } } : null;
}
const parseAppeal: HostParser = ({ segs }) => (validId(segs[0]) && validId(segs[1]) ? { name: 'Result', params: { proofId: segs[0], appealId: segs[1] } } : null);
const parseLedger: HostParser = ({ segs, q }) => { const ledgerId = segs[0] ?? q('ledgerId'); return validId(ledgerId) ? { name: 'Ledger', params: { ledgerId } } : null; };
const validDay = (day: number | undefined) => day === undefined || (Number.isInteger(day) && day >= 0 && day <= 6);
function parseRota({ id, q }: LinkParts): DeepLinkDestination | null {
  const householdId = id('rota', 'householdId'), dayRaw = q('day'), day = dayRaw === null ? undefined : Number(dayRaw);
  if (!validId(householdId) || !validDay(day)) return null;
  return { name: 'RotaWeek', params: day === undefined ? { householdId } : { householdId, day } };
}
const parseRankUp: HostParser = ({ segs, q }) => { const rank = (segs[0] ?? q('rank') ?? '') as Rank; return ranks.has(rank) ? { name: 'RankUp', params: { rank } } : null; };
const parseDuel: HostParser = ({ id }) => { const duelId = id('duel', 'duelId'); return validId(duelId) ? { name: 'Friends', params: { duelId } } : null; };
const parseSpot: HostParser = ({ id }) => { const householdId = id('spot', 'householdId'); return validId(householdId) ? { name: 'SpotCheck', params: { householdId } } : null; };

// A Map, so a host such as `constructor` can't reach an Object prototype member.
const hostParsers = new Map<string, HostParser>([
  ['rift-window', parseRift], ['rift', parseRift],
  ['result', parseResult], ['proof', parseResult],
  ['appeal', parseAppeal],
  ['ledger', parseLedger],
  ['rota-week', parseRota], ['rota', parseRota],
  ['rank-up', parseRankUp],
  ['friends', parseDuel], ['duel', parseDuel],
  ['spot-check', parseSpot], ['spot', parseSpot],
]);

export function parseDeepLink(raw: string): DeepLinkDestination | null {
  let url: URL;
  try { url = new URL(raw); } catch { return null; }
  if (url.protocol !== 'rift:') return null;
  const host = url.hostname.toLowerCase();
  const segs = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  const parse = hostParsers.get(host);
  if (!parse) return null;
  const q = (k: string) => url.searchParams.get(k);
  return parse({ segs, q, id: (short, key) => (host === short ? segs[0] : segs[0] ?? q(key)) });
}

export function isQuietHour(hour: number, quiet: QuietHours): boolean {
  if (!quiet.enabled) return false;
  if (quiet.startHour === quiet.endHour) return true;
  return quiet.startHour < quiet.endHour ? hour >= quiet.startHour && hour < quiet.endHour : hour >= quiet.startHour || hour < quiet.endHour;
}

export function validateNotificationSettings(s: NotificationSettings): string | null {
  const okHour = (h: number) => Number.isInteger(h) && h >= 0 && h <= 23;
  if (!okHour(s.quietHours.startHour) || !okHour(s.quietHours.endHour)) return 'Quiet hours must be between 0 and 23.';
  if (!Number.isInteger(s.weeklyCap) || s.weeklyCap < 0 || s.weeklyCap > 50) return 'Weekly cap must be between 0 and 50.';
  return null;
}
