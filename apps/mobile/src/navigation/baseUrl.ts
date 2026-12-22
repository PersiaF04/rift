// Sub-path URL helpers so React Navigation stays under EXPO_BASE_URL when served from a subpath.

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
  GSPArgs extends unknown[],
  GSPRet,
  GPSArgs extends unknown[],
>(
  linking: T,
  baseUrl: string | undefined,
  codecs: {
    getStateFromPath: (path: string, ...args: GSPArgs) => GSPRet;
    getPathFromState: (...args: GPSArgs) => string;
  },
): T & {
  getStateFromPath?: (path: string, ...args: GSPArgs) => GSPRet;
  getPathFromState?: (...args: GPSArgs) => string;
} {
  const base = normalizeBaseUrl(baseUrl);
  if (!base) return linking;
  return {
    ...linking,
    getStateFromPath: (path: string, ...args: GSPArgs) => codecs.getStateFromPath(stripBaseUrl(path, base), ...args),
    getPathFromState: (...args: GPSArgs) => prependBaseUrl(codecs.getPathFromState(...args), base),
  };
}
