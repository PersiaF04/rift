import { createPgDb } from "./db/pg.ts";
import { createServer } from "./server.ts";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
createServer({ db: createPgDb(url), clock: () => new Date() }).listen(Number(process.env.PORT ?? 3000));
