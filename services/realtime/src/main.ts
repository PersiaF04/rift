import { bindSignals, dbUrlOf, startService, type Env } from '../../runtime.ts';
export const startRealtime = (env: Env = process.env) =>
  startService({ name: 'realtime', defaultPort: 3003, checks: (e) => [dbUrlOf(e), e.REDIS_URL] }, env);
bindSignals(import.meta.url, startRealtime);
