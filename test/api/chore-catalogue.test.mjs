import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { xpFor } from '@rift/rules';
import {
  ROOMS, CatalogueError, parseChore, loadCatalogue, choresByRoom, choreById, choreXp, toRotaItems,
} from '../../services/api/src/modules/quests-rota/index.ts';

const good = { id: 'kitchen-wipe', room: 'kitchen', name: 'Wipe counters', effort: 1, minutes: 5, cadence: 'daily' };
const fsOf = (files) => ({ readFile: async (p) => files[p] ?? Promise.reject(new Error(`ENOENT ${p}`)) });

test('parseChore accepts valid chores and rejects invalid fields', () => {
  assert.deepEqual(parseChore(good), good);
  const bad = [
    null, { ...good, id: '' }, { ...good, room: 'attic' }, { ...good, name: '   ' },
    { ...good, effort: 0 }, { ...good, effort: 4 }, { ...good, minutes: 0 }, { ...good, minutes: 5.5 }, { ...good, cadence: 'yearly' },
  ];
  for (const c of bad) assert.throws(() => parseChore(c), CatalogueError, JSON.stringify(c));
});

test('loadCatalogue skips blank lines and rejects bad JSON or duplicate ids', async () => {
  const line = JSON.stringify(good);
  assert.equal((await loadCatalogue('c.jsonl', fsOf({ 'c.jsonl': `${line}\n\n` }))).length, 1);
  await assert.rejects(loadCatalogue('c.jsonl', fsOf({ 'c.jsonl': `${line}\n${line}\n` })), /duplicate/);
  await assert.rejects(loadCatalogue('c.jsonl', fsOf({ 'c.jsonl': '{bad' })), CatalogueError);
});

test('seeded catalogue has at least 60 chores across all 8 rooms with XP and rota weights', async () => {
  const fs = { readFile: (p) => readFile(new URL(`../../${p}`, import.meta.url), 'utf8') };
  const catalogue = await loadCatalogue('fixtures/chores/catalogue.jsonl', fs);
  assert.ok(catalogue.length >= 60, `expected >= 60 chores, got ${catalogue.length}`);
  assert.equal(ROOMS.length, 8);
  for (const room of ROOMS) {
    assert.ok(choresByRoom(catalogue, room).length > 0, `room ${room} must have chores`);
  }
  assert.deepEqual([...new Set(catalogue.map((c) => c.effort))].sort(), [1, 2, 3]);
  for (const chore of catalogue) {
    assert.equal(choreXp(chore), xpFor('chore', chore.effort));
    assert.deepEqual(choreById(catalogue, chore.id), chore);
  }
  const rotaItems = toRotaItems(catalogue);
  assert.equal(rotaItems.length, catalogue.length);
  assert.deepEqual(Object.keys(rotaItems[0]).sort(), ['effort', 'id', 'name', 'room']);
});
