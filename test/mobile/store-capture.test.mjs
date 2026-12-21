import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  PREVIEW_SECONDS_PER_SHOT, SHOTS, VIEWPORTS,
  chromeArgs, ffmpegConcatList, ffmpegPreviewArgs, startStaticServer,
} from '../../apps/mobile/store/capture.mjs';
import { devRoutes, routes } from '../../apps/mobile/src/navigation/routes.ts';
import { pathFor } from '../../apps/mobile/src/navigation/linking.ts';

test('store capture covers both small and large phone viewports', () => {
  const ids = VIEWPORTS.map((v) => v.id);
  assert.ok(ids.includes('small-phone'));
  assert.ok(ids.includes('large-phone'));
  const small = VIEWPORTS.find((v) => v.id === 'small-phone');
  const large = VIEWPORTS.find((v) => v.id === 'large-phone');
  assert.ok(large.width * large.scale > small.width * small.scale);
  assert.equal(small.width * small.scale, 1170);
  assert.equal(small.height * small.scale, 2532);
  assert.equal(large.width * large.scale, 1290);
  assert.equal(large.height * large.scale, 2796);
});

test('store shots reference only real player routes and never dev routes', () => {
  const realNames = new Set(routes.map((r) => r.name));
  const devNames = new Set(devRoutes.map((r) => r.name));
  assert.ok(SHOTS.length >= 5, 'need at least 5 store shots');
  for (const shot of SHOTS) {
    assert.ok(realNames.has(shot.route), `unknown route: ${shot.route}`);
    assert.ok(!devNames.has(shot.route), `dev route must not appear in store shots: ${shot.route}`);
    const basePath = shot.path.split('?')[0];
    assert.equal(basePath, `/${pathFor(shot.route)}`);
  }
});

test('preview video duration fits App Store 15-30s preview requirement', () => {
  const totalSeconds = SHOTS.length * PREVIEW_SECONDS_PER_SHOT;
  assert.ok(totalSeconds >= 15 && totalSeconds <= 30, `preview duration ${totalSeconds}s outside 15-30s`);
});

test('chromeArgs and ffmpegPreviewArgs build deterministic capture commands', () => {
  const args = chromeArgs('http://127.0.0.1:8765/home', '/tmp/home.png', VIEWPORTS[0]);
  assert.ok(args.includes('--headless=new'));
  assert.ok(args.includes('--window-size=390,844'));
  assert.ok(args.includes('--force-device-scale-factor=3'));
  assert.ok(args.includes('--screenshot=/tmp/home.png'));
  assert.equal(args.at(-1), 'http://127.0.0.1:8765/home');

  const concat = ffmpegConcatList(['/tmp/a.png', '/tmp/b.png'], 3);
  assert.match(concat, /file '\/tmp\/a\.png'\nduration 3\nfile '\/tmp\/b\.png'\nduration 3\nfile '\/tmp\/b\.png'\n/);

  const ffArgs = ffmpegPreviewArgs('/tmp/list.txt', '/tmp/preview.mp4', 18);
  assert.ok(ffArgs.includes('libx264') && ffArgs.includes('yuv420p') && ffArgs.includes('aac'));
  assert.equal(ffArgs.at(-1), '/tmp/preview.mp4');
});

test('startStaticServer serves prefixed CI EXPO_BASE_URL assets and 404s missing assets', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rift-cap-'));
  mkdirSync(join(dir, '_expo/static'), { recursive: true });
  writeFileSync(join(dir, 'index.html'), '<script src="/rift/pr-1/_expo/static/app.js"></script>');
  writeFileSync(join(dir, '_expo/static/app.js'), 'console.log(1);');
  const srv = await startStaticServer(dir);
  try {
    const js = await fetch(`${srv.url}/rift/pr-1/_expo/static/app.js`);
    assert.equal(js.status, 200);
    assert.match(js.headers.get('content-type'), /javascript/);
    assert.equal((await fetch(`${srv.url}/rift/pr-1/_expo/static/missing.js`)).status, 404);
    assert.equal((await fetch(`${srv.url}/home`)).status, 200);
  } finally {
    await srv.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
