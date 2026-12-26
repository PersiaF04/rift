import test from 'node:test';
import assert from 'node:assert/strict';
import { createPgProblemReports, parseProblemReport } from '../../services/api/src/feedback/index.ts';
import { freshDb, skip } from './helper.mjs';

test('parseProblemReport trims the app shape, drops blank optionals and extra keys', () => {
  assert.deepEqual(parseProblemReport({ description: '  The timer froze\n', screen: ' Rift ', screenshotRef: 'frame-1', extra: 1 }),
    { description: 'The timer froze', screen: 'Rift', screenshotRef: 'frame-1' });
  assert.deepEqual(parseProblemReport({ description: 'x', screen: '  ', screenshotRef: '' }), { description: 'x' });
});

test('parseProblemReport rejects a blank description or non-text fields with a 422', () => {
  const bad = [null, {}, { description: '   ' }, { description: 7 }, { description: 'x', screen: 1 }, { description: 'x', screenshotRef: { id: 'f' } }];
  for (const body of bad) {
    assert.throws(() => parseProblemReport(body), (e) => e.status === 422 && e.code === 'invalid_problem_report', JSON.stringify(body));
  }
});

test('postgres: a report is one row with its screenshot reference; the receipt says whether it has one', { skip }, async (t) => {
  const { db, done } = await freshDb();
  t.after(done);
  await db.query("INSERT INTO players (id, status, created_at) VALUES ('p1', 'anonymous', now())");
  let n = 0;
  const store = createPgProblemReports(db, () => `report-${++n}`);
  const at = Date.UTC(2026, 11, 26, 9);
  assert.deepEqual(await store.file('p1', { description: 'Stuck', screen: 'Rift', screenshotRef: 'frame-1' }, at), { reportId: 'report-1', hasScreenshot: true });
  assert.deepEqual(await store.file('p1', { description: 'Again' }, at), { reportId: 'report-2', hasScreenshot: false });
  const { rows } = await db.query('SELECT id, player_id, description, screen, screenshot_ref, created_at FROM problem_reports ORDER BY id');
  assert.deepEqual(rows.map((r) => ({ ...r, created_at: r.created_at.toISOString() })), [
    { id: 'report-1', player_id: 'p1', description: 'Stuck', screen: 'Rift', screenshot_ref: 'frame-1', created_at: '2026-12-26T09:00:00.000Z' },
    { id: 'report-2', player_id: 'p1', description: 'Again', screen: null, screenshot_ref: null, created_at: '2026-12-26T09:00:00.000Z' },
  ]);
  await assert.rejects(store.file('nobody', { description: 'x' }, at), /foreign key/);
  await assert.rejects(store.file('p1', { description: '' }, at), /check constraint/);
});

test('postgres: deleting the player removes their reports', { skip }, async (t) => {
  const { db, done } = await freshDb();
  t.after(done);
  await db.query("INSERT INTO players (id, status, created_at) VALUES ('p1', 'anonymous', now())");
  await createPgProblemReports(db, () => 'r1').file('p1', { description: 'x' }, 0);
  await db.query("DELETE FROM players WHERE id = 'p1'");
  assert.equal((await db.query('SELECT count(*)::int AS n FROM problem_reports')).rows[0].n, 0);
});
