import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../../services/api/src/modules/', import.meta.url).pathname;
const MODULES = ['quests-rota', 'proof', 'progression', 'households', 'learning', 'social'];

test('all six modules exist with an index.ts port', () => {
  assert.deepEqual(readdirSync(root).sort(), [...MODULES].sort());
  for (const m of MODULES) assert.ok(existsSync(join(root, m, 'index.ts')), m);
});

test('modules import other modules only through index.ts', () => {
  for (const m of MODULES) {
    for (const f of readdirSync(join(root, m), { recursive: true })) {
      if (!String(f).endsWith('.ts')) continue;
      const src = readFileSync(join(root, m, String(f)), 'utf8');
      for (const [, spec] of src.matchAll(/from\s+['"]([^'"]+)['"]/g)) {
        const other = MODULES.find((o) => o !== m && new RegExp(`(^|/)${o}(/|$)`).test(spec));
        if (other) assert.match(spec, new RegExp(`${other}/index(\\.ts)?$`), `${m}/${f} -> ${spec}`);
      }
    }
  }
});
