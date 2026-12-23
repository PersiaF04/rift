import { createConnection } from 'node:net';
import type { RedisLike } from './bucket.ts';

function encode(parts: (string | number)[]): Buffer {
  const chunks: Buffer[] = [Buffer.from(`*${parts.length}\r\n`)];
  for (const p of parts) {
    const b = Buffer.from(String(p));
    chunks.push(Buffer.from(`$${b.length}\r\n`), b, Buffer.from('\r\n'));
  }
  return Buffer.concat(chunks);
}

type Parsed = { val: unknown; next: number } | null;

/** `$len\r\n<bytes>\r\n`; a negative length is the null bulk string. */
function parseBulk(buf: Buffer, eol: number, len: number): Parsed {
  if (len < 0) return { val: null, next: eol + 2 };
  if (buf.length < eol + 2 + len + 2) return null;
  return { val: buf.subarray(eol + 2, eol + 2 + len).toString('utf8'), next: eol + 2 + len + 2 };
}

/** `*count\r\n` followed by count values; null until every element has arrived. */
function parseArray(buf: Buffer, eol: number, count: number): Parsed {
  const items: unknown[] = [];
  let pos = eol + 2;
  for (let k = 0; k < count; k++) {
    const r = parse(buf, pos);
    if (!r) return null;
    items.push(r.val);
    pos = r.next;
  }
  return { val: items, next: pos };
}

function parse(buf: Buffer, i = 0): Parsed {
  const eol = buf.indexOf('\r\n', i);
  if (eol === -1) return null;
  const type = buf[i];
  const line = buf.subarray(i + 1, eol).toString('utf8');
  if (type === 43) return { val: line, next: eol + 2 };
  if (type === 45) return { val: new Error(line), next: eol + 2 };
  if (type === 58) return { val: Number(line), next: eol + 2 };
  if (type === 36) return parseBulk(buf, eol, Number(line));
  if (type === 42) return parseArray(buf, eol, Number(line));
  throw new Error(`unexpected RESP byte: ${type}`);
}

export interface RedisClient extends RedisLike {
  cmd(...args: (string | number)[]): Promise<unknown>;
  close(): Promise<void>;
}

/** Minimal zero-dependency RESP2 client over TCP for EVALSHA and SCRIPT LOAD. */
export function createRedisClient(url: string): RedisClient {
  const u = new URL(url);
  const sock = createConnection({ host: u.hostname || '127.0.0.1', port: Number(u.port || 6379) });
  let buf = Buffer.alloc(0);
  const queue: { ok: (v: unknown) => void; err: (e: Error) => void }[] = [];
  sock.on('data', (chunk: Buffer) => {
    buf = Buffer.concat([buf, chunk]);
    for (let r = parse(buf); r; r = parse(buf)) {
      buf = buf.subarray(r.next);
      const q = queue.shift();
      if (!q) continue;
      if (r.val instanceof Error) q.err(r.val);
      else q.ok(r.val);
    }
  });
  sock.on('error', (e) => { while (queue.length) queue.shift()!.err(e); });
  const send = (...args: (string | number)[]) => new Promise<unknown>((ok, err) => {
    queue.push({ ok, err });
    sock.write(encode(args));
  });
  const db = u.pathname.replace(/^\//, '');
  const ready = db ? send('SELECT', db) : Promise.resolve();
  const cmd = async (...args: (string | number)[]) => { await ready; return send(...args); };
  return {
    cmd,
    evalsha: (sha, keys, args) => cmd('EVALSHA', sha, keys.length, ...keys, ...args) as Promise<[number, number]>,
    scriptLoad: (script) => cmd('SCRIPT', 'LOAD', script) as Promise<string>,
    close: () => new Promise<void>((r) => { sock.end(); sock.once('close', () => r()); }),
  };
}
