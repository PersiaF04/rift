import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { createSessionSigner } from '../../services/api/src/accounts/session.ts';
import { boardRoutes, createVerificationGate, dailyBoard, loadCatalogue } from '../../services/api/src/modules/quests-rota/index.ts';
import { CATALOGUE_PATH } from '../../services/api/src/v1.ts';
import { withV1 } from './support/v1.mjs';

const DAY = 86_400_000;
const sessions = createSessionSigner('board-secret-board-secret-board-000', () => 0);
const chore = (id, effort, cadence = 'daily') => ({ id, room: 'kitchen', name: `Do ${id}`, effort, minutes: 5, cadence });
const catalogue = [chore('a', 1), chore('b', 2), chore('w', 3, 'weekly'), chore('c', 3), chore('d', 1), chore('e', 2), chore('f', 1)];
const closed = createVerificationGate();

test('a board holds 5 distinct daily chores with server XP previews and housemate proof under a closed gate', () => {
  const board = dailyBoard(catalogue, closed, 'p1', 0);
  assert.equal(board.length, 5);
  assert.equal(new Set(board.map((r) => r.id)).size, 5);
  assert.ok(board.every((r) => r.id !== 'w' && r.cadence === 'daily' && r.kind === 'chore' && r.sample === false));
  assert.ok(board.every((r) => r.proofKind === 'housemate' && r.xpPreview > 0));
  const b = board.find((r) => r.id === 'b');
  if (b) assert.deepEqual([b.title, b.effort], ['Do b', 2]);
});

test('camera proof is offered only once chores pass the verification gate', () => {
  assert.ok(dailyBoard(catalogue, createVerificationGate(['chore']), 'p1', 0).every((r) => r.proofKind === 'camera'));
  assert.ok(dailyBoard(catalogue, createVerificationGate(['study']), 'p1', 0).every((r) => r.proofKind === 'housemate'));
});

test('a board holds all day and moves one step the next UTC day; tiny or empty catalogues cap the size', () => {
  const ids = (now) => dailyBoard(catalogue, closed, 'p1', now).map((r) => r.id);
  assert.deepEqual(ids(1), ids(DAY - 1));
  assert.deepEqual(ids(DAY).slice(0, 4), ids(0).slice(1));
  assert.equal(dailyBoard([chore('x', 1)], closed, 'p1', 0).length, 1);
  assert.deepEqual(dailyBoard([chore('w', 1, 'weekly')], closed, 'p1', 0), []);
});

const routes = boardRoutes({ catalogue: async () => catalogue, gate: closed, sessions, now: () => 3 * DAY });
const get = (call, headers) => call('/v1/quests/board', { method: 'GET', headers });

test('GET /v1/quests/board returns the caller\'s board and asOf; no or forged tokens get 401', () => withV1(routes, async (call) => {
  const r = await get(call, { authorization: `Bearer ${sessions.issue('p1')}` });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { rifts: dailyBoard(catalogue, closed, 'p1', 3 * DAY), asOf: new Date(3 * DAY).toISOString() });
  assert.deepEqual([(await get(call, {})).status, (await get(call, {})).body.error.code], [401, 'unauthorized']);
  const forged = createSessionSigner('f'.repeat(32), () => 0).issue('p1');
  assert.equal((await get(call, { authorization: `Bearer ${forged}` })).status, 401);
}));

test('GET /v1/rifts/:riftId serves a Rift on the caller\'s board today; off-board ids are 404 and tokens are required', () => withV1(routes, async (call) => {
  const rift = (id, headers) => call(`/v1/rifts/${encodeURIComponent(id)}`, { method: 'GET', headers });
  const bearer = (p) => ({ authorization: `Bearer ${sessions.issue(p)}` });
  const board = dailyBoard(catalogue, closed, 'p1', 3 * DAY);
  for (const r of board) assert.deepEqual(await rift(r.id, bearer('p1')), { status: 200, body: r });
  const off = catalogue.find((c) => c.cadence === 'daily' && !board.some((r) => r.id === c.id));
  assert.deepEqual(await rift(off.id, bearer('p1')), { status: 404, body: { error: { code: 'rift_not_on_board', message: 'rift_not_on_board' } } });
  assert.equal((await rift('w', bearer('p1'))).status, 404, 'weekly chores are never on a daily board');
  assert.equal((await rift('no such rift', bearer('p1'))).status, 404);
  assert.equal((await rift(board[0].id, {})).status, 401);
}));

test('the shipped catalogue parses, fills a board, and the api image bundles it', async () => {
  const real = await loadCatalogue(CATALOGUE_PATH, { readFile: (p) => readFile(p, 'utf8') });
  assert.equal(dailyBoard(real, closed, 'smoke', Date.now()).length, 5);
  const apiStage = readFileSync('Dockerfile', 'utf8').split(/^FROM /m).find((s) => s.startsWith('base AS api'));
  assert.match(apiStage, /^COPY .*fixtures\/chores \.\/fixtures\/chores$/m);
  assert.match(readFileSync('.dockerignore', 'utf8'), /^!fixtures\/chores$/m);
});
