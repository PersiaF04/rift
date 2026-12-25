import type { IncomingHttpHeaders } from 'node:http';
import type { SessionSigner } from '../accounts/session.ts';
import { HttpError } from './router.ts';

/** The player a `Bearer` session token names; 401 `unauthorized` when it is missing, forged or expired. */
export function bearerPlayer(sessions: SessionSigner, headers: IncomingHttpHeaders): string {
  const [, token] = /^Bearer (\S+)$/.exec(String(headers.authorization ?? '')) ?? [];
  const id = token ? sessions.verify(token) : null;
  if (!id) throw new HttpError(401, 'unauthorized');
  return id;
}
