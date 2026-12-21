import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanupEmptyApps } from '../../scripts/ci/cleanup-empty-fly-apps.mjs';

test('cleanupEmptyApps deletes only empty legacy apps and never deletes apps with machines or volumes', () => {
  const destroyed = [];
  const run = (args) => {
    const key = args.join(' ');
    if (key === 'apps list --org personal --json') {
      return JSON.stringify([
        { Name: 'rift-staging-api' },
        { Name: 'rift-staging-notifier' },
        { Name: 'rift-staging-realtime' },
      ]);
    }
    if (key === 'status --app rift-staging-notifier --json') return JSON.stringify({ Machines: [] });
    if (key === 'volumes list --app rift-staging-notifier --json') return JSON.stringify([]);
    if (key === 'status --app rift-staging-realtime --json') return JSON.stringify({ Machines: [{ id: 'm1' }] });
    if (args[0] === 'apps' && args[1] === 'destroy') { destroyed.push(args[2]); return ''; }
    throw new Error(`unexpected flyctl call: ${key}`);
  };
  const result = cleanupEmptyApps({ run });
  assert.deepEqual(result, {
    deleted: ['rift-staging-notifier'],
    skipped: [{ app: 'rift-staging-realtime', reason: 'has-machines' }],
  });
  assert.deepEqual(destroyed, ['rift-staging-notifier']);
});

test('cleanupEmptyApps skips apps with volumes, missing apps, or malformed status', () => {
  const run = (args) => {
    const key = args.join(' ');
    if (key === 'apps list --org personal --json') return JSON.stringify([{ Name: 'rift-staging-notifier' }]);
    if (key === 'status --app rift-staging-notifier --json') return JSON.stringify({ Machines: [] });
    if (key === 'volumes list --app rift-staging-notifier --json') return JSON.stringify([{ id: 'vol_1' }]);
    throw new Error(`unexpected flyctl call: ${key}`);
  };
  assert.deepEqual(cleanupEmptyApps({ run }), {
    deleted: [],
    skipped: [
      { app: 'rift-staging-notifier', reason: 'has-volumes' },
      { app: 'rift-staging-realtime', reason: 'not-found' },
    ],
  });
});
