import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionSigner } from '../../services/api/src/accounts/session.ts';
import { feedbackRoutes } from '../../services/api/src/feedback/index.ts';
import { createServer } from '../../services/api/src/server.ts';
import { createV1 } from '../../services/api/src/v1.ts';
import { withV1 } from './support/v1.mjs';
import { freshDb, skip } from './helper.mjs';

const sessions = createSessionSigner('report-secret-report-secret-report-0', () => 0);
const AT = Date.UTC(2026, 11, 26, 9);
const REPORT = { description: 'The timer froze', screen: 'Rift', screenshotRef: 'frame-1' };
const memoryStore = () => ({ filed: [], async file(playerId, input, at) { this.filed.push({ playerId, input, at }); return { reportId: `r${this.filed.length}`, hasScreenshot: Boolean(input.screenshotRef) }; } });
const auth = (player) => ({ authorization: `Bearer ${sessions.issue(player)}` });
const post = (call, body, headers) => call('/v1/feedback/reports', { method: 'POST', body: JSON.stringify(body), headers });

test('POST files the report for the caller and replays the receipt for a repeated key', () => {
  const reports = memoryStore();
  return withV1(feedbackRoutes({ reports, sessions, now: () => AT }), async (call) => {
    const first = await post(call, REPORT, { ...auth('p1'), 'idempotency-key': 'report-key-1' });
    assert.deepEqual(first, { status: 201, body: { reportId: 'r1', hasScreenshot: true } });
    assert.deepEqual(await post(call, { description: 'other' }, { ...auth('p1'), 'idempotency-key': 'report-key-1' }), first);
    assert.deepEqual(reports.filed, [{ playerId: 'p1', input: REPORT, at: AT }]);
    const second = await post(call, { description: 'No shot' }, { ...auth('p2'), 'idempotency-key': 'report-key-1' });
    assert.deepEqual(second, { status: 201, body: { reportId: 'r2', hasScreenshot: false } });
  });
});

test('a report needs a bearer token and an Idempotency-Key; a bad body is a 422 and files nothing', () => {
  const reports = memoryStore();
  return withV1(feedbackRoutes({ reports, sessions, now: () => AT }), async (call) => {
    assert.equal((await post(call, REPORT, { 'idempotency-key': 'report-key-2' })).status, 401);
    assert.equal((await post(call, REPORT, auth('p1'))).status, 400);
    const bad = await post(call, { description: '  ' }, { ...auth('p1'), 'idempotency-key': 'report-key-3' });
    assert.deepEqual([bad.status, bad.body.error.code], [422, 'invalid_problem_report']);
    assert.equal(reports.filed.length, 0);
  });
});

test('postgres: createV1 files one row per key, and a rejected body leaves its key free for a retry', { skip }, async (t) => {
  const { db, done } = await freshDb();
  const server = createServer({ db, clock: () => new Date(0), v1: createV1(db, { SESSION_SECRET: 'report-wiring-secret-report-wiring-0' }, () => AT) });
  await new Promise((r) => server.listen(0, r));
  t.after(async () => { await new Promise((r) => server.close(r)); await done(); });
  const url = (p) => `http://127.0.0.1:${server.address().port}${p}`;
  const { token } = await fetch(url('/v1/auth/anonymous'), { method: 'POST', headers: { 'idempotency-key': 'report-anon-1' } }).then((r) => r.json());
  const send = (body) => fetch(url('/v1/feedback/reports'), {
    method: 'POST', body: JSON.stringify(body), headers: { authorization: `Bearer ${token}`, 'idempotency-key': 'report-post-1', 'content-type': 'application/json' },
  });
  assert.equal((await send({ description: '' })).status, 422);
  const res = await send(REPORT);
  const receipt = await res.json();
  assert.equal(res.status, 201);
  assert.equal(receipt.hasScreenshot, true);
  assert.deepEqual(await send({ description: 'again' }).then((r) => r.json()), receipt);
  const { rows } = await db.query('SELECT id, description, screen, screenshot_ref, created_at FROM problem_reports');
  assert.deepEqual(rows, [{ id: receipt.reportId, description: 'The timer froze', screen: 'Rift', screenshot_ref: 'frame-1', created_at: new Date(AT) }]);
});
