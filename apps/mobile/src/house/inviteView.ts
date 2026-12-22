import type { ApiResult, Household } from '../api/types.ts';
import type { ScreenState } from '../states/screenState.ts';
import { encodeQr, inviteLink, parseInviteCode } from './qr.ts';

export type InviteQr = { link: string; code: string; expiresAt: string; matrix: boolean[][] | null; expired: boolean };

export function safeQr(invite: Household['invite']): InviteQr {
  const link = inviteLink(invite.code);
  if (invite.expired) return { link, code: invite.code, expiresAt: invite.expiresAt, matrix: null, expired: true };
  try { return { link, code: invite.code, expiresAt: invite.expiresAt, matrix: encodeQr(link), expired: false }; }
  catch { return { link, code: invite.code, expiresAt: invite.expiresAt, matrix: null, expired: false }; }
}

export function inviteView(state: ScreenState<Household>, input: string) {
  if (state.kind !== 'ready' && state.kind !== 'empty') return { kind: 'state' as const, state };
  const qr = state.kind === 'ready' ? safeQr(state.data.invite) : null;
  return { kind: 'form' as const, hasHouse: state.kind === 'ready', qr, code: parseInviteCode(input || (qr?.code ?? '')) };
}

export function joinOutcome(r: ApiResult<Household>) {
  if (r.ok) return { state: { kind: 'ready', data: r.value } as ScreenState<Household>, status: `Joined ${r.value.name}.`, navigate: true, clearKey: true };
  return { status: r.error.kind === 'invalid' ? r.error.message : "That didn't save. Try again.", navigate: false, clearKey: r.error.kind === 'invalid' };
}

export function rotateOutcome(r: ApiResult<Household>) {
  if (r.ok) return { state: { kind: 'ready', data: r.value } as ScreenState<Household>, status: `New invite ${r.value.invite.code}.`, clearKey: true };
  return { status: "That didn't save. Try again.", clearKey: false };
}
