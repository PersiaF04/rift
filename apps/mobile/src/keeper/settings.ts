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
// The tone radio group in screen order: each option keeps its sample line so the choice is heard before it is saved.
export const toneOptions = (selected: KeeperTone) =>
  (Object.keys(toneCopy) as KeeperTone[]).map((tone) => ({ tone, ...toneCopy[tone], checked: tone === selected }));
export const createMemoryStorage = (): SettingsStorage => { let v: string | null = null; return { get: async () => v, set: async (n) => { v = n; } }; };
// Durable adapter over any async key-value store (AsyncStorage on native and web), injected by the screen.
export type KeyValueStore = { getItem(k: string): Promise<string | null>; setItem(k: string, v: string): Promise<void> };
export const keyValueSettingsStorage = (kv: KeyValueStore): SettingsStorage => ({ get: () => kv.getItem(STORAGE_KEY), set: (v) => kv.setItem(STORAGE_KEY, v) });
const readStored = async (s: SettingsStorage): Promise<Stored | null> => { try { const r = await s.get(); return r ? JSON.parse(r) as Stored : null; } catch { return null; } };
const persist = (s: SettingsStorage, settings: KeeperSettings, pendingKey?: IdempotencyKey) => s.set(JSON.stringify(pendingKey ? { settings, pendingKey } : { settings }));

export async function syncKeeperSettings(provider: RiftProvider, storage: SettingsStorage): Promise<SettingsResult> {
  const cached = await readStored(storage);
  if (cached?.pendingKey) {
    const pushed = await provider.saveKeeperSettings({ tone: cached.settings.tone, quietHours: cached.settings.quietHours }, cached.pendingKey);
    if (!pushed.ok) return { ok: true, settings: cached.settings, synced: false, error: pushed.error };
    await persist(storage, pushed.value);
    return { ok: true, settings: pushed.value, synced: true };
  }
  const remote = await provider.getKeeperSettings();
  // Last writer wins: a confirmed local save newer than the server copy (e.g. a fresh replay session) is kept.
  if (remote.ok && cached && cached.settings.updatedAt > remote.value.updatedAt) return { ok: true, settings: cached.settings, synced: true };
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
