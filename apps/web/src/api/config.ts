export type WebApiConfig = { mode: 'http'; baseUrl: string } | { mode: 'replay'; baseUrl: null };

export function parseWebApiBaseUrl(raw: string | undefined): string {
  const trimmed = raw?.trim();
  if (!trimmed) throw new Error('NEXT_PUBLIC_API_URL is required when NEXT_PUBLIC_RIFT_PROVIDERS=http (set replay for tests or offline)');
  let parsed: URL;
  try { parsed = new URL(trimmed); } catch { throw new Error(`Invalid NEXT_PUBLIC_API_URL: "${trimmed}"`); }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Invalid NEXT_PUBLIC_API_URL protocol "${parsed.protocol}"; expected http: or https:`);
  }
  return trimmed.replace(/\/+$/, '');
}

export function readWebApiConfig(env: Record<string, string | undefined> = process.env): WebApiConfig {
  const mode = env.NEXT_PUBLIC_RIFT_PROVIDERS || env.RIFT_PROVIDERS || 'http';
  if (mode === 'replay') return { mode: 'replay', baseUrl: null };
  if (mode !== 'http') throw new Error(`Unknown NEXT_PUBLIC_RIFT_PROVIDERS "${mode}"; available: http, replay`);
  return { mode: 'http', baseUrl: parseWebApiBaseUrl(env.NEXT_PUBLIC_API_URL) };
}

export function apiUrl(path: string, config: WebApiConfig = readWebApiConfig()): string {
  if (config.mode !== 'http') throw new Error('apiUrl requires HTTP provider mode');
  return `${config.baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
}
