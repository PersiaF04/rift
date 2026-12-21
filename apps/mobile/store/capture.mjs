import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export const VIEWPORTS = [
  { id: 'small-phone', width: 390, height: 844, scale: 3, target: 'Google Play & iPhone 6.1"' },
  { id: 'large-phone', width: 430, height: 932, scale: 3, target: 'App Store 6.7"' },
];

export const SHOTS = [
  { id: '01-welcome', route: 'Welcome', path: '/welcome?page=1', caption: 'Real chores. Real proof.' },
  { id: '02-lens', route: 'Lens', path: '/lens', caption: 'The Lens scans and redacts on device' },
  { id: '03-home', route: 'Home', path: '/home', caption: 'Today’s Rifts on the quest board' },
  { id: '04-result', route: 'Result', path: '/result', caption: 'Proof sealed with one-tap appeal' },
  { id: '05-household', route: 'Household', path: '/household', caption: 'Fair weekly household rota' },
  { id: '06-status', route: 'Status', path: '/status', caption: 'Climb from Rank E to S' },
];

export const PREVIEW_SECONDS_PER_SHOT = 3;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml',
};

export function chromeArgs(url, outFile, vp) {
  return [
    '--headless=new', '--no-sandbox', '--hide-scrollbars',
    `--window-size=${vp.width},${vp.height}`, `--force-device-scale-factor=${vp.scale}`,
    '--virtual-time-budget=8000', `--screenshot=${outFile}`, url,
  ];
}

export function ffmpegConcatList(files, secondsPerShot = PREVIEW_SECONDS_PER_SHOT) {
  const esc = (f) => `file '${f.replaceAll("'", "'\\''")}'`;
  const lines = files.flatMap((f) => [esc(f), `duration ${secondsPerShot}`]);
  if (files.length > 0) lines.push(esc(files.at(-1)));
  return `${lines.join('\n')}\n`;
}

export function ffmpegPreviewArgs(concatFile, outMp4, durationSeconds) {
  return [
    '-y', '-f', 'concat', '-safe', '0', '-i', concatFile,
    '-f', 'lavfi', '-t', String(durationSeconds), '-i', 'anullsrc=r=44100:cl=stereo',
    '-vf', 'scale=886:1920:force_original_aspect_ratio=decrease,pad=886:1920:(ow-iw)/2:(oh-ih)/2,format=yuv420p',
    '-c:v', 'libx264', '-r', '30', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', outMp4,
  ];
}

export function startStaticServer(rootDir) {
  const root = resolve(rootDir);
  const rootPrefix = root.endsWith(sep) ? root : `${root}${sep}`;
  const indexFile = join(root, 'index.html');
  const basePrefix = readFileSync(indexFile, 'utf8').match(/src="([^"]*)\/_expo\//)?.[1] ?? '';
  const server = createServer((req, res) => {
    const raw = (req.url ?? '/').split('?')[0];
    const reqPath = basePrefix && raw.startsWith(`${basePrefix}/`) ? raw.slice(basePrefix.length) : raw;
    const candidate = resolve(root, `.${reqPath}`);
    const isFile = candidate.startsWith(rootPrefix) && existsSync(candidate) && statSync(candidate).isFile();
    if (!isFile && extname(reqPath)) { res.writeHead(404); res.end(); return; }
    const file = isFile ? candidate : indexFile;
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => {
    done({ url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => server.close(r)) });
  }));
}

export async function captureStoreAssets({
  outDir,
  webDir,
  run = execFileAsync,
  chrome = process.env.CHROME_BIN ?? 'google-chrome',
  ffmpeg = process.env.FFMPEG_BIN ?? 'ffmpeg',
}) {
  const distDir = webDir ?? join(outDir, 'web-export');
  mkdirSync(outDir, { recursive: true });
  if (!webDir) {
    await run('npx', ['expo', 'export', '--platform', 'web', '--output-dir', distDir], {
      cwd: resolve('apps/mobile'),
    });
  }
  const server = await startStaticServer(distDir);
  const manifest = { viewports: VIEWPORTS, shots: [], preview: null };
  try {
    for (const vp of VIEWPORTS) {
      const vpDir = join(outDir, vp.id);
      mkdirSync(vpDir, { recursive: true });
      for (const shot of SHOTS) {
        const file = join(vpDir, `${shot.id}.png`);
        await run(chrome, chromeArgs(`${server.url}${shot.path}`, file, vp));
        manifest.shots.push({ viewport: vp.id, ...shot, file });
      }
    }
  } finally {
    await server.close();
  }
  const largeFiles = manifest.shots.filter((s) => s.viewport === 'large-phone').map((s) => s.file);
  const concatFile = join(outDir, 'preview-frames.txt');
  writeFileSync(concatFile, ffmpegConcatList(largeFiles));
  const durationSeconds = largeFiles.length * PREVIEW_SECONDS_PER_SHOT;
  const mp4 = join(outDir, 'preview.mp4');
  await run(ffmpeg, ffmpegPreviewArgs(concatFile, mp4, durationSeconds));
  manifest.preview = { file: mp4, durationSeconds, fps: 30 };
  writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return manifest;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const outIdx = process.argv.indexOf('--out');
  const outDir = resolve(outIdx >= 0 ? process.argv[outIdx + 1] : '/tmp/rift-store-assets');
  const webIdx = process.argv.indexOf('--web-dir');
  const webDir = webIdx >= 0 ? resolve(process.argv[webIdx + 1]) : undefined;
  await captureStoreAssets({ outDir, webDir });
}
