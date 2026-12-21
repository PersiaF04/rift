// Sub-path URL helpers so React Navigation stays under EXPO_BASE_URL on GitHub Pages.

export function normalizeBaseUrl(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim().replace(/^\/+|\/+$/g, '');
  return trimmed ? `/${trimmed}` : '';
}

function hasBasePrefix(path: string, base: string): boolean {
  if (!path.startsWith(base)) return false;
  const next = path[base.length];
  return next === undefined || next === '/' || next === '?' || next === '#';
}

export function stripBaseUrl(path: string, baseUrl: string | undefined): string {
  const base = normalizeBaseUrl(baseUrl);
  if (!base || !hasBasePrefix(path, base)) return path;
  const rest = path.slice(base.length);
  return !rest || rest.startsWith('?') || rest.startsWith('#') ? `/${rest}` : rest;
}

export function prependBaseUrl(path: string, baseUrl: string | undefined): string {
  const base = normalizeBaseUrl(baseUrl);
  if (!base || hasBasePrefix(path, base)) return path;
  if (!path || path === '/') return `${base}/`;
  if (path.startsWith('?') || path.startsWith('#')) return `${base}/${path}`;
  return path.startsWith('/') ? `${base}${path}` : `${base}/${path}`;
}

export function withBaseUrl<
  T extends object,
  GSP extends (path: string, ...args: any[]) => any,
  GPS extends (...args: any[]) => string,
>(
  linking: T,
  baseUrl: string | undefined,
  codecs: { getStateFromPath: GSP; getPathFromState: GPS },
): T & { getStateFromPath?: GSP; getPathFromState?: GPS } {
  const base = normalizeBaseUrl(baseUrl);
  if (!base) return linking;
  return {
    ...linking,
    getStateFromPath: ((path: string, ...args: any[]) => codecs.getStateFromPath(stripBaseUrl(path, base), ...args)) as GSP,
    getPathFromState: ((...args: any[]) => prependBaseUrl(codecs.getPathFromState(...args), base)) as GPS,
  };
}
