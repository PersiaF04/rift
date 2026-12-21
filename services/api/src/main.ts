import type { Db, Row } from './db/ports.ts';
import { createServer } from './server.ts';
import { initTelemetry } from './telemetry/telemetry.ts';
import { bindSignals, dbUrlOf, probeTcp, type Env } from '../../runtime.ts';

export function startApi(env: Env = process.env) {
  const db: Db = {
    query: async <R extends Row = Row>() => { await probeTcp(dbUrlOf(env)); return { rows: [{ '?column?': 1 }] as unknown as R[] }; },
    tx: async (fn) => fn(db),
  };
  const telemetry = initTelemetry({ env });
  const server = createServer({ db, clock: () => new Date(), telemetry });
  server.listen(Number(env.PORT ?? 3000), env.HOST ?? '0.0.0.0');
  return { server, stop: async () => { await new Promise<void>((r) => server.close(() => r())); await telemetry.shutdown(); } };
}
bindSignals(import.meta.url, startApi);
