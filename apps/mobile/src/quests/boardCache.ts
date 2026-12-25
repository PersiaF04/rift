import type { ApiResult, QuestBoard, Rift } from '../api/types.ts';
import { plural, t } from '../i18n/index.ts';
import type { RiftProvider } from '../providers/RiftProvider.ts';

export type BoardStorage = { get(): Promise<string | null>; set(value: string): Promise<void> };
export type KeyValueStore = { getItem(k: string): Promise<string | null>; setItem(k: string, v: string): Promise<void> };
export type CachedBoard = { board: QuestBoard; savedAt: string };
export type BoardLoadResult = ApiResult<{ board: QuestBoard; cached: boolean; savedAt?: string }>;

const STORAGE_KEY = 'rift.quest.board.v1';
export const createMemoryBoardStorage = (): BoardStorage => { let v: string | null = null; return { get: async () => v, set: async (n) => { v = n; } }; };
export const keyValueBoardStorage = (kv: KeyValueStore): BoardStorage => ({ get: () => kv.getItem(STORAGE_KEY), set: (v) => kv.setItem(STORAGE_KEY, v) });

const isRift = (v: unknown): v is Rift => {
  if (!v || typeof v !== 'object') return false;
  const r = v as Record<string, unknown>;
  const hasStrings = [r.id, r.title, r.proofKind].every((x) => typeof x === 'string' && x.length > 0);
  return hasStrings && [1, 2, 3].includes(r.effort as number) && typeof r.xpPreview === 'number' && Number.isFinite(r.xpPreview) && typeof r.sample === 'boolean';
};
const isValidBoard = (b: unknown): b is QuestBoard =>
  !!b && typeof b === 'object' && typeof (b as Record<string, unknown>).asOf === 'string' && Array.isArray((b as Record<string, unknown>).rifts) && ((b as Record<string, unknown>).rifts as unknown[]).every(isRift);

export function parseCachedBoard(raw: string | null): CachedBoard | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Record<string, unknown> | null;
    if (!p || typeof p !== 'object' || typeof p.savedAt !== 'string' || Number.isNaN(Date.parse(p.savedAt))) return null;
    return isValidBoard(p.board) ? { board: p.board, savedAt: p.savedAt } : null;
  } catch { return null; }
}

export const readCachedBoard = async (s: BoardStorage): Promise<CachedBoard | null> => { try { return parseCachedBoard(await s.get()); } catch { return null; } };
export const readCachedRift = async (s: BoardStorage, riftId: string): Promise<Rift | null> => (await readCachedBoard(s))?.board.rifts.find((r) => r.id === riftId) ?? null;

export async function loadBoardWithCache(provider: RiftProvider, storage?: BoardStorage, now = () => new Date().toISOString()): Promise<BoardLoadResult> {
  const remote = await provider.getQuestBoard();
  if (remote.ok) {
    if (storage) try { await storage.set(JSON.stringify({ board: remote.value, savedAt: now() })); } catch { /* ignore */ }
    return { ok: true, value: { board: remote.value, cached: false } };
  }
  if (remote.error.kind !== 'offline' || !storage) return remote;
  const cached = await readCachedBoard(storage);
  return cached ? { ok: true, value: { board: cached.board, cached: true, savedAt: cached.savedAt } } : remote;
}

export function formatBoardAge(savedAt: string, nowMs = Date.now()): string {
  const mins = Math.max(0, Math.floor((nowMs - Date.parse(savedAt)) / 60_000));
  if (mins < 1) return t('board.ageJustNow');
  if (mins < 60) return plural('board.ageMinutes', mins);
  const hours = Math.floor(mins / 60);
  return hours < 24 ? plural('board.ageHours', hours) : plural('board.ageDays', Math.floor(hours / 24));
}

export const savedBoardStatus = (savedAt: string, nowMs = Date.now()): string => t('board.savedOnPhone', { age: formatBoardAge(savedAt, nowMs) });
