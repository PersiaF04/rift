import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { captureStoreAssets, SHOTS, VIEWPORTS } from '../../apps/mobile/store/capture.mjs';

test('captureStoreAssets drives chrome per shot and ffmpeg once, without expo export', async () => {
  const webDir = mkdtempSync(join(tmpdir(), 'rift-web-'));
  const outDir = mkdtempSync(join(tmpdir(), 'rift-out-'));
  writeFileSync(join(webDir, 'index.html'), '<html></html>');
  const calls = [];
  const run = async (cmd, args) => { calls.push([cmd, args]); };
  const m = await captureStoreAssets({ outDir, webDir, run, chrome: 'chrome', ffmpeg: 'ffmpeg' });
  assert.equal(calls.filter(([c]) => c === 'chrome').length, VIEWPORTS.length * SHOTS.length);
  assert.equal(calls.filter(([c]) => c === 'ffmpeg').length, 1);
  assert.equal(calls.some(([, a]) => a.includes('expo')), false);
  assert.equal(m.shots.length, 12);
  assert.ok(m.preview.durationSeconds >= 15 && m.preview.durationSeconds <= 30);
  assert.equal(JSON.parse(readFileSync(join(outDir, 'manifest.json'), 'utf8')).shots.length, 12);
  assert.match(readFileSync(join(outDir, 'preview-frames.txt'), 'utf8'), /^file '/);
});
