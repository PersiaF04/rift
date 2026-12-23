import type { IncomingHttpHeaders } from 'node:http';
import type { SessionSigner } from '../accounts/session.ts';
import { HttpError } from './router.ts';

/** The player a `Bearer` session token names; 401 `unauthorized` when it is missing, forged or expired. */
export function bearerPlayer(sessions: SessionSigner, headers: IncomingHttpHeaders): string {
  const m = /^Bearer (\S+)$/.exec(String(headers.authorization ?? ''));
  const id = m ? sessions.verify(m[1]) : null;
  if (!id) throw new HttpError(401, 'unauthorized');
  return id;
}
