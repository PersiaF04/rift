// Minimal ISO/IEC 18004 Version 2-L (25x25, up to 32 UTF-8 bytes) QR encoder + invite link helpers.
const SIZE = 25;
const DATA_BYTES = 34;
const EC_BYTES = 10;

// Every index below stays inside arrays this file sizes itself; `?? 0` and the row guard only satisfy the checker.
const xorAt = (a: number[], i: number, v: number) => { a[i] = (a[i] ?? 0) ^ v; };

const gfMul = (a: number, b: number) => {
  let r = 0;
  for (let i = 0; i < 8; i++) {
    if (b & 1) r ^= a;
    a = (a << 1) ^ (a & 0x80 ? 0x11d : 0);
    b >>= 1;
  }
  return r;
};

const rsPoly = () => {
  let g = [1];
  for (let i = 0; i < EC_BYTES; i++) {
    const next = new Array<number>(g.length + 1).fill(0);
    const f = Array.from({ length: i }).reduce<number>((a) => gfMul(a, 2), 1);
    g.forEach((gj, j) => { xorAt(next, j, gj); xorAt(next, j + 1, gfMul(gj, f)); });
    g = next;
  }
  return g;
};

const rsEcc = (data: number[]) => {
  const gen = rsPoly();
  const rem = [...data, ...new Array<number>(EC_BYTES).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const coef = rem[i];
    if (coef) gen.forEach((gj, j) => xorAt(rem, i + j, gfMul(gj, coef)));
  }
  return rem.slice(data.length);
};

const formatBits = () => {
  let v = 0b01000 << 10; // EC level L (01), mask 0 (000)
  for (let i = 14; i >= 10; i--) if ((v >> i) & 1) v ^= 0b10100110111 << (i - 10);
  return ((0b01000 << 10) | v) ^ 0b101010000010010;
};

const buildStream = (bytes: number[]) => {
  const bits: number[] = [];
  const push = (v: number, n: number) => { for (let i = n - 1; i >= 0; i--) bits.push((v >> i) & 1); };
  push(0b0100, 4); push(bytes.length, 8);
  for (const b of bytes) push(b, 8);
  push(0, Math.min(4, DATA_BYTES * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const codewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) codewords.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  for (let pad = 0; codewords.length < DATA_BYTES; pad++) codewords.push(pad % 2 ? 0x11 : 0xec);
  return [...codewords, ...rsEcc(codewords)].flatMap((b) => Array.from({ length: 8 }, (_, i) => (b >> (7 - i)) & 1));
};

const placePatterns = (put: (r: number, c: number, v: boolean) => void) => {
  const finder = (r0: number, c0: number) => {
    for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++)
      put(r0 + r, c0 + c, r >= 0 && r <= 6 && c >= 0 && c <= 6 && (Math.max(Math.abs(r - 3), Math.abs(c - 3)) !== 2));
  };
  finder(0, 0); finder(0, SIZE - 7); finder(SIZE - 7, 0);
  for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) put(18 + r, 18 + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
  for (let i = 8; i < SIZE - 8; i++) { put(6, i, i % 2 === 0); put(i, 6, i % 2 === 0); }
  put(SIZE - 8, 8, true);
  const fmt = formatBits();
  const c1: [number, number][] = [[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],[7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8]];
  const c2: [number, number][] = [[24,8],[23,8],[22,8],[21,8],[20,8],[19,8],[18,8],[8,17],[8,18],[8,19],[8,20],[8,21],[8,22],[8,23],[8,24]];
  // c1 and c2 each carry the 15 format bits, most significant first.
  [...c1, ...c2].forEach(([r, c], i) => put(r, c, Boolean((fmt >> (14 - (i % 15))) & 1)));
};

const placeData = (m: boolean[][], res: boolean[][], stream: number[]) => {
  let bi = 0;
  for (let col = SIZE - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    const up = ((SIZE - 1 - col) >> 1) % 2 === 0;
    for (let step = 0; step < SIZE; step++) {
      const r = up ? SIZE - 1 - step : step;
      const row = m[r], reserved = res[r];
      if (!row || !reserved) continue;
      for (const c of [col, col - 1]) if (!reserved[c]) row[c] = Boolean(stream[bi++] ?? 0) !== ((r + c) % 2 === 0);
    }
  }
};

export function encodeQr(text: string): boolean[][] {
  const bytes = [...new TextEncoder().encode(text)];
  if (bytes.length === 0 || bytes.length > DATA_BYTES - 2) throw new Error('QR payload must be 1..32 UTF-8 bytes');
  const m = Array.from({ length: SIZE }, () => new Array<boolean>(SIZE).fill(false));
  const res = Array.from({ length: SIZE }, () => new Array<boolean>(SIZE).fill(false));
  placePatterns((r, c, v) => {
    const row = m[r], reserved = res[r];
    if (row && reserved && c >= 0 && c < SIZE) { row[c] = v; reserved[c] = true; }
  });
  placeData(m, res, buildStream(bytes));
  return m;
}

export const inviteLink = (code: string) => `rift://invite?code=${code.trim().toUpperCase()}`;

export function parseInviteCode(raw: string): string {
  const s = raw.trim();
  const q = s.match(/[?&]code=([A-Za-z0-9-]+)/i) ?? s.match(/\/invite\/([A-Za-z0-9-]+)/i);
  return (q?.[1] ?? s).toUpperCase();
}
