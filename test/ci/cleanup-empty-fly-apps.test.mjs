import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanupEmptyApps } from '../../scripts/ci/cleanup-empty-fly-apps.mjs';

const APPS = [{ Name: 'rift-staging-api' }, { Name: 'rift-staging-notifier' }, { Name: 'rift-staging-realtime' }, { Name: 'rift-staging-workers' }];

function fakeFlyctl(map, calls = []) {
  return (args) => {
    const key = args.join(' ');
    calls.push(key);
    for (const [prefix, value] of Object.entries(map)) {
      if (key === prefix || key.startsWith(prefix)) return typeof value === 'function' ? value(args) : value;
    }
    throw new Error(`unexpected flyctl call: ${key}`);
  };
}

test('cleanupEmptyApps lists machines across the org, destroys legacy leftovers and deletes emptied apps', () => {
  const calls = [];
  const run = fakeFlyctl({
    'apps list --org personal --json': JSON.stringify(APPS),
    'machines list --app rift-staging-api --json': JSON.stringify([{ id: 'a1' }]),
    'machines list --app rift-staging-notifier --json': JSON.stringify([{ id: 'm1' }, { id: 'm2' }]),
    'machines list --app rift-staging-realtime --json': JSON.stringify([{ id: 'm3' }]),
    'machines list --app rift-staging-workers --json': JSON.stringify([{ id: 'w1' }]),
    'volumes list --app rift-staging-notifier --json': JSON.stringify([]),
    'volumes list --app rift-staging-realtime --json': JSON.stringify([]),
    'volumes list --app rift-staging-workers --json': JSON.stringify([]),
    'machine destroy': '',
    'apps destroy': '',
  }, calls);
  const result = cleanupEmptyApps({ run });
  assert.deepEqual(result.destroyedMachines.sort(), [
    'rift-staging-notifier/m1', 'rift-staging-notifier/m2', 'rift-staging-realtime/m3',
  ]);
  assert.deepEqual(result.deleted.sort(), ['rift-staging-notifier', 'rift-staging-realtime']);
  assert.deepEqual(result.skipped, []);
  assert.ok(calls.includes('machine destroy m1 --app rift-staging-notifier --force'));
  assert.ok(calls.includes('machine destroy m3 --app rift-staging-realtime --force'));
  assert.ok(calls.includes('apps destroy rift-staging-notifier --yes'));
  // machines of non-legacy apps are listed for visibility but never destroyed
  assert.deepEqual(result.machines['rift-staging-api'], ['a1']);
  assert.ok(!calls.some((c) => c.includes('machine destroy a1')));
});

test('cleanupEmptyApps frees machines but keeps the app when volumes remain', () => {
  const calls = [];
  const run = fakeFlyctl({
    'apps list --org personal --json': JSON.stringify(APPS.slice(0, 3)),
    'machines list --app rift-staging-api --json': JSON.stringify([]),
    'machines list --app rift-staging-notifier --json': JSON.stringify([{ id: 'm1' }]),
    'machines list --app rift-staging-realtime --json': JSON.stringify([]),
    'volumes list --app rift-staging-notifier --json': JSON.stringify([{ id: 'vol_1' }]),
    'volumes list --app rift-staging-realtime --json': JSON.stringify([]),
    'machine destroy': '',
    'apps destroy': '',
  }, calls);
  const result = cleanupEmptyApps({ run });
  assert.deepEqual(result.destroyedMachines, ['rift-staging-notifier/m1']);
  assert.deepEqual(result.deleted, ['rift-staging-realtime']);
  assert.deepEqual(result.skipped, [{ app: 'rift-staging-notifier', reason: 'has-volumes' }]);
  assert.ok(!calls.includes('apps destroy rift-staging-notifier --yes'));
});

test('cleanupEmptyApps reports missing apps and malformed machine lists without deleting', () => {
  const run = fakeFlyctl({
    'apps list --org personal --json': JSON.stringify([{ Name: 'rift-staging-notifier' }]),
    'machines list --app rift-staging-notifier --json': 'not json',
  });
  const result = cleanupEmptyApps({ run });
  assert.deepEqual(result.deleted, []);
  assert.deepEqual(result.destroyedMachines, []);
  assert.deepEqual(result.skipped, [
    { app: 'rift-staging-notifier', reason: 'unknown-machines' },
    { app: 'rift-staging-realtime', reason: 'not-found' },
  ]);
});

test('cleanupEmptyApps keeps the app when a machine fails to destroy', () => {
  const run = fakeFlyctl({
    'apps list --org personal --json': JSON.stringify(APPS.slice(0, 3)),
    'machines list --app rift-staging-api --json': JSON.stringify([]),
    'machines list --app rift-staging-notifier --json': JSON.stringify([{ id: 'm1' }]),
    'machines list --app rift-staging-realtime --json': JSON.stringify([]),
    'machine destroy m1': () => { throw new Error('boom'); },
    'volumes list --app rift-staging-realtime --json': JSON.stringify([]),
    'apps destroy rift-staging-realtime --yes': '',
  });
  const result = cleanupEmptyApps({ run });
  assert.deepEqual(result.destroyedMachines, []);
  assert.deepEqual(result.skipped, [{ app: 'rift-staging-notifier', reason: 'machine-destroy-failed' }]);
  assert.deepEqual(result.deleted, ['rift-staging-realtime']);
});

test('cleanupEmptyApps scales live worker apps down to one machine without deleting them', () => {
  const calls = [];
  const run = fakeFlyctl({
    'apps list --org personal --json': JSON.stringify(APPS),
    'machines list --app rift-staging-api --json': JSON.stringify([{ id: 'a1' }]),
    'machines list --app rift-staging-notifier --json': JSON.stringify([]),
    'machines list --app rift-staging-realtime --json': JSON.stringify([]),
    'machines list --app rift-staging-workers --json': JSON.stringify([{ id: 'w1' }, { id: 'w2' }, { id: 'w3' }]),
    'scale count 1 --app rift-staging-workers --yes': '',
    'volumes list --app rift-staging-notifier --json': JSON.stringify([]),
    'volumes list --app rift-staging-realtime --json': JSON.stringify([]),
    'apps destroy': '',
  }, calls);
  const result = cleanupEmptyApps({ run });
  assert.deepEqual(result.scaled, [{ app: 'rift-staging-workers', from: 3 }]);
  assert.deepEqual(result.machines['rift-staging-workers'], ['w1', 'w2', 'w3']);
  assert.ok(!calls.some((c) => c.startsWith('machine destroy w')));
  assert.ok(!calls.some((c) => c === 'apps destroy rift-staging-workers --yes'));
});

test('cleanupEmptyApps skips on unreadable volumes, keeps destroying after one failure and only scales apps over one machine', () => {
  const calls = [];
  const run = fakeFlyctl({
    'apps list --org personal --json': JSON.stringify([{ name: 'rift-staging-notifier' }, { Name: 'rift-staging-realtime' }, { Name: 'rift-staging-workers' }]),
    'machines list --app rift-staging-notifier --json': JSON.stringify([{ ID: 'n1' }]),
    'machines list --app rift-staging-realtime --json': JSON.stringify([{ id: 'r1' }, { id: 'r2' }]),
    'machines list --app rift-staging-workers --json': JSON.stringify([{ id: 'w1' }, { id: 'w2' }, { id: 'w3' }]),
    'volumes list --app rift-staging-notifier --json': 'not json',
    'machine destroy r1': () => { throw new Error('busy'); },
    'machine destroy': '',
    'scale count 1 --app rift-staging-workers --yes': '',
  }, calls);
  const result = cleanupEmptyApps({ run });
  assert.deepEqual(result.scaled, [{ app: 'rift-staging-workers', from: 3 }]);
  assert.deepEqual(result.skipped, [
    { app: 'rift-staging-notifier', reason: 'unknown-volumes' },
    { app: 'rift-staging-realtime', reason: 'machine-destroy-failed' },
  ]);
  assert.deepEqual(result.destroyedMachines, ['rift-staging-notifier/n1', 'rift-staging-realtime/r2']);
  assert.deepEqual(result.deleted, []);
  assert.equal(calls.filter((c) => c.startsWith('apps destroy')).length, 0);
});
