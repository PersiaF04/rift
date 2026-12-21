// Adds SPA 404.html fallback (and PR subpath redirect from root 404.html) for gh-pages.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RESTORE_MARKER = 'rift:spa';
const RESTORE_SCRIPT = `<script>(function(){try{var p=sessionStorage.getItem('${RESTORE_MARKER}');if(p){sessionStorage.removeItem('${RESTORE_MARKER}');history.replaceState(null,'',p);}}catch(e){}})()</script>`;
const PR_REDIRECT_SCRIPT = `<script>(function(){try{var m=location.pathname.match(/^(\\/[^/]+\\/pr-\\d+)\\/.+/);if(m){sessionStorage.setItem('${RESTORE_MARKER}',location.pathname+location.search+location.hash);location.replace(m[1]+'/');}}catch(e){}})()</script>`;

function injectAfterHead(html, snippet) {
  return /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => `${m}${snippet}`) : `${snippet}${html}`;
}

export function prepareSpaFallback({ distDir, isRoot = false }) {
  const indexPath = join(distDir, 'index.html');
  const raw = readFileSync(indexPath, 'utf8');
  const indexHtml = raw.includes(RESTORE_MARKER) ? raw : injectAfterHead(raw, RESTORE_SCRIPT);
  writeFileSync(indexPath, indexHtml, 'utf8');
  const notFoundHtml = isRoot ? injectAfterHead(indexHtml, PR_REDIRECT_SCRIPT) : indexHtml;
  writeFileSync(join(distDir, '404.html'), notFoundHtml, 'utf8');
  return { indexPath, notFoundPath: join(distDir, '404.html'), isRoot };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const distDir = args.find((a) => !a.startsWith('--'));
  if (!distDir) throw new Error('Usage: node scripts/ci/prepare-spa-fallback.mjs <distDir> [--root]');
  prepareSpaFallback({ distDir, isRoot: args.includes('--root') });
}
