export type SfxCue =
  | 'system-open' | 'notice-alert' | 'quest-accepted' | 'proof-accepted'
  | 'proof-rejected' | 'rift-open' | 'rank-up' | 'stat-up' | 'button-tap';

export const SFX_CUES: readonly SfxCue[] = [
  'system-open', 'notice-alert', 'quest-accepted', 'proof-accepted',
  'proof-rejected', 'rift-open', 'rank-up', 'stat-up', 'button-tap',
];
export const SFX_MUTE_KEY = 'rift.sfx.muted';

export type SfxPlayer = { play(): void; seekTo?(seconds: number): Promise<void> | void };
export type SfxStorage = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> };
export type SfxDeps = {
  loadPlayer: (cue: SfxCue) => SfxPlayer | null;
  configureAudio?: () => Promise<void> | void;
  haptic?: () => Promise<void> | void;
  storage?: SfxStorage;
};

export function createSfxController(deps: SfxDeps) {
  const players = new Map<SfxCue, SfxPlayer>();
  const listeners = new Set<() => void>();
  let preloading: Promise<void> | undefined;
  let muted = false, userActivated = false;
  const emit = () => { for (const fn of listeners) fn(); };

  const loadCue = (cue: SfxCue) => {
    try { const p = deps.loadPlayer(cue); if (p) players.set(cue, p); } catch { /* missing asset must never crash */ }
  };

  // Every caller shares one load, so awaiting it means the cues and the mute setting are in.
  const preload = (): Promise<void> => (preloading ??= load());

  async function load(): Promise<void> {
    try { await deps.configureAudio?.(); } catch { /* ignore */ }
    try {
      const saved = await deps.storage?.getItem(SFX_MUTE_KEY);
      if (saved === '1' || saved === '0') { muted = saved === '1'; emit(); }
    } catch { /* ignore */ }
    for (const cue of SFX_CUES) loadCue(cue);
  }

  const tapHaptic = () => { try { void deps.haptic?.(); } catch { /* haptics optional */ } };
  // Restart from the top so a quick repeat replays the cue; a failing player reports false, never throws.
  const restart = (p: SfxPlayer): boolean => { try { void p.seekTo?.(0); p.play(); return true; } catch { return false; } };

  // `haptic: false` lets a caller that drives its own haptic pattern (signature moments) skip the tap haptic.
  function play(cue: SfxCue, opts?: { userGesture?: boolean; haptic?: boolean }): boolean {
    if (opts?.userGesture) userActivated = true;
    if (!userActivated || muted) return false;
    if (opts?.haptic !== false) tapHaptic();
    const p = players.get(cue);
    return p ? restart(p) : false;
  }

  async function setMuted(next: boolean): Promise<void> {
    if (muted === next) return;
    muted = next;
    emit();
    try { await deps.storage?.setItem(SFX_MUTE_KEY, next ? '1' : '0'); } catch { /* ignore */ }
  }

  return {
    preload, play, unlock: () => { userActivated = true; }, isMuted: () => muted, setMuted,
    subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
  };
}
