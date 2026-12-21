import type { ApiError, IdempotencyKey, KeeperSettings, KeeperSettingsInput, KeeperTone, QuietHours } from '../api/types.ts';
import type { RiftProvider } from '../providers/RiftProvider.ts';

export type SettingsStorage = { get(): Promise<string | null>; set(value: string): Promise<void> };
export type SettingsResult = { ok: true; settings: KeeperSettings; synced: boolean; error?: ApiError } | { ok: false; error: ApiError };
type Stored = { settings: KeeperSettings; pendingKey?: IdempotencyKey };

const STORAGE_KEY = 'rift.keeper.settings.v1';
const isHour = (h: number) => Number.isInteger(h) && h >= 0 && h <= 23;
export const formatHour = (h: number) => `${String(h).padStart(2, '0')}:00`;
export const stepHour = (h: number, delta: 1 | -1) => (h + delta + 24) % 24;
export const validateQuietHours = (q: QuietHours): string | null =>
  !isHour(q.startHour) || !isHour(q.endHour) ? 'Quiet hours must use whole hours from 00:00 to 23:00.'
    : q.enabled && q.startHour === q.endHour ? 'Start and end hours must differ when quiet hours are on.' : null;
export const isQuietHour = (q: QuietHours, hour: number): boolean =>
  !q.enabled || !isHour(hour) || validateQuietHours(q) !== null ? false
    : q.startHour < q.endHour ? hour >= q.startHour && hour < q.endHour : hour >= q.startHour || hour < q.endHour;
export const toneCopy: Record<KeeperTone, { label: string; sample: string }> = {
  strict: { label: 'Strict', sample: 'A Rift has opened. Clear the desk.' },
  encouraging: { label: 'Encouraging', sample: 'A Rift has opened. One small clear and you are moving.' },
};
export const createMemoryStorage = (): SettingsStorage => { let v: string | null = null; return { get: async () => v, set: async (n) => { v = n; } }; };
const webStore = (globalThis as { localStorage?: { getItem(k: string): string | null; setItem(k: string, v: string): void } }).localStorage;
export const defaultSettingsStorage: SettingsStorage = webStore
  ? { get: async () => webStore.getItem(STORAGE_KEY), set: async (v) => { webStore.setItem(STORAGE_KEY, v); } } : createMemoryStorage();
const readStored = async (s: SettingsStorage): Promise<Stored | null> => { try { const r = await s.get(); return r ? JSON.parse(r) as Stored : null; } catch { return null; } };
const persist = (s: SettingsStorage, settings: KeeperSettings, pendingKey?: IdempotencyKey) => s.set(JSON.stringify(pendingKey ? { settings, pendingKey } : { settings }));

export async function syncKeeperSettings(provider: RiftProvider, storage = defaultSettingsStorage): Promise<SettingsResult> {
  const cached = await readStored(storage);
  if (cached?.pendingKey) {
    const pushed = await provider.saveKeeperSettings({ tone: cached.settings.tone, quietHours: cached.settings.quietHours }, cached.pendingKey);
    if (!pushed.ok) return { ok: true, settings: cached.settings, synced: false, error: pushed.error };
    await persist(storage, pushed.value);
    return { ok: true, settings: pushed.value, synced: true };
  }
  const remote = await provider.getKeeperSettings();
  if (remote.ok) { await persist(storage, remote.value); return { ok: true, settings: remote.value, synced: true }; }
  return cached ? { ok: true, settings: cached.settings, synced: false, error: remote.error } : remote;
}

export async function saveKeeperSettings(input: KeeperSettingsInput, provider: RiftProvider, storage: SettingsStorage, key: IdempotencyKey): Promise<SettingsResult> {
  const invalid = validateQuietHours(input.quietHours);
  if (invalid) return { ok: false, error: { kind: 'invalid', message: invalid } };
  const local: KeeperSettings = { ...input, updatedAt: new Date().toISOString() };
  await persist(storage, local, key);
  const remote = await provider.saveKeeperSettings(input, key);
  if (!remote.ok) return { ok: true, settings: local, synced: false, error: remote.error };
  await persist(storage, remote.value);
  return { ok: true, settings: remote.value, synced: true };
}
