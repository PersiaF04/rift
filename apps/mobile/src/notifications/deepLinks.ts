// Notification kinds (E11.R2) and exact deep links (E11.R4) for Rift, proof, Ledger and house flows.

export const NOTIFICATION_KINDS = [
  'rota_turn',
  'rift_waiting',
  'proof_judged',
  'appeal_outcome',
  'rank_up',
  'ledger_ready',
  'duel_result',
] as const;

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export const KIND_LABEL: Record<NotificationKind, string> = {
  rota_turn: 'Rota turns',
  rift_waiting: 'Rift waiting',
  proof_judged: 'Proof verdicts',
  appeal_outcome: 'Appeal outcomes',
  rank_up: 'Rank-ups',
  ledger_ready: 'Weekly Ledger',
  duel_result: 'Duel results',
};

export type DeepLinkTarget =
  | { kind: 'rota_turn'; turnId: string }
  | { kind: 'rift_waiting'; riftId: string }
  | { kind: 'proof_judged'; proofId: string }
  | { kind: 'appeal_outcome'; appealId: string }
  | { kind: 'rank_up'; rank: string }
  | { kind: 'ledger_ready'; ledgerId: string }
  | { kind: 'duel_result'; duelId: string };

export type ScreenDestination =
  | { screen: 'RotaWeek'; params: { turnId: string } }
  | { screen: 'ActiveRift'; params: { riftId: string } }
  | { screen: 'Result'; params: { proofId: string } }
  | { screen: 'Appeal'; params: { appealId: string } }
  | { screen: 'RankUp'; params: { rank: string } }
  | { screen: 'Ledger'; params: { ledgerId: string } }
  | { screen: 'Friends'; params: { duelId: string } };

const SCHEME = 'rift://';

const encode = (id: string): string => {
  const trimmed = id.trim();
  if (!trimmed) throw new Error('Deep link id must be non-empty');
  return encodeURIComponent(trimmed);
};

export function deepLinkFor(target: DeepLinkTarget): string {
  switch (target.kind) {
    case 'rota_turn': return `${SCHEME}rota/${encode(target.turnId)}`;
    case 'rift_waiting': return `${SCHEME}rift/${encode(target.riftId)}`;
    case 'proof_judged': return `${SCHEME}proof/${encode(target.proofId)}`;
    case 'appeal_outcome': return `${SCHEME}appeal/${encode(target.appealId)}`;
    case 'rank_up': return `${SCHEME}rank-up/${encode(target.rank)}`;
    case 'ledger_ready': return `${SCHEME}ledger/${encode(target.ledgerId)}`;
    case 'duel_result': return `${SCHEME}duel/${encode(target.duelId)}`;
  }
}

export function parseDeepLink(url: string): DeepLinkTarget | null {
  if (!url.startsWith(SCHEME)) return null;
  const body = url.slice(SCHEME.length).split(/[?#]/, 1)[0];
  const parts = body.split('/');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  let id: string;
  try { id = decodeURIComponent(parts[1]).trim(); } catch { return null; }
  if (!id) return null;
  switch (parts[0]) {
    case 'rota': return { kind: 'rota_turn', turnId: id };
    case 'rift': return { kind: 'rift_waiting', riftId: id };
    case 'proof': return { kind: 'proof_judged', proofId: id };
    case 'appeal': return { kind: 'appeal_outcome', appealId: id };
    case 'rank-up': return { kind: 'rank_up', rank: id };
    case 'ledger': return { kind: 'ledger_ready', ledgerId: id };
    case 'duel': return { kind: 'duel_result', duelId: id };
    default: return null;
  }
}

export function routeForTarget(target: DeepLinkTarget): ScreenDestination {
  switch (target.kind) {
    case 'rota_turn': return { screen: 'RotaWeek', params: { turnId: target.turnId } };
    case 'rift_waiting': return { screen: 'ActiveRift', params: { riftId: target.riftId } };
    case 'proof_judged': return { screen: 'Result', params: { proofId: target.proofId } };
    case 'appeal_outcome': return { screen: 'Appeal', params: { appealId: target.appealId } };
    case 'rank_up': return { screen: 'RankUp', params: { rank: target.rank } };
    case 'ledger_ready': return { screen: 'Ledger', params: { ledgerId: target.ledgerId } };
    case 'duel_result': return { screen: 'Friends', params: { duelId: target.duelId } };
  }
}
