// Speech and voice I/O ports for voice-first play and hands-busy mode (E7.R2, E16.R3).
// Native speech recognition and TTS adapters plug in here; tests and replay mode use fakes.

export type ListenError = 'denied' | 'unavailable' | 'timeout' | 'offline';
export type ListenResult = { ok: true; transcript: string } | { ok: false; error: ListenError };
export interface SpeechInPort { listen(): Promise<ListenResult>; stop(): void; }
export interface SpeechOutPort { speak(text: string): Promise<void>; stop(): void; }

export const silentSpeechOut: SpeechOutPort = { async speak() {}, stop() {} };
export const unavailableSpeechIn: SpeechInPort = { async listen() { return { ok: false, error: 'unavailable' }; }, stop() {} };

export function createScriptedSpeechIn(turns: readonly (string | ListenResult)[]): SpeechInPort {
  let i = 0;
  return {
    async listen() {
      const next = turns[i++];
      if (next === undefined) return { ok: false, error: 'timeout' };
      return typeof next === 'string' ? { ok: true, transcript: next } : next;
    },
    stop() { i = turns.length; },
  };
}

// Honours mute while always emitting on-screen captions (E16.R2).
export function createCaptionedSpeechOut(
  out: SpeechOutPort = silentSpeechOut,
  options: { muted?: boolean; onCaption?: (line: string) => void } = {},
): SpeechOutPort {
  return {
    async speak(text: string) {
      options.onCaption?.(text);
      if (!options.muted) await out.speak(text);
    },
    stop() { out.stop(); },
  };
}

export type MicPermission = 'undetermined' | 'granted' | 'denied' | 'restricted' | 'revoked';

export type RecognitionOutcome =
  | { kind: 'heard'; transcript: string; confidence: number }
  | { kind: 'noisy'; confidence: number }
  | { kind: 'timeout' }
  | { kind: 'offline' }
  | { kind: 'interrupted' };

export interface VoicePort {
  permission(): Promise<MicPermission>;
  requestPermission(): Promise<MicPermission>;
  listen(): Promise<RecognitionOutcome>;
  speak(text: string): Promise<void>;
  stop(): void;
}

export type ReplayVoiceOptions = {
  permission?: MicPermission;
  requestResult?: MicPermission;
  outcomes?: readonly RecognitionOutcome[];
  spoken?: string[];
};

export function createReplayVoice(opts: ReplayVoiceOptions = {}): VoicePort {
  let perm: MicPermission = opts.permission ?? 'granted';
  let index = 0;
  const outcomes = opts.outcomes ?? [{ kind: 'timeout' }];
  return {
    permission: async () => perm,
    requestPermission: async () => (perm = opts.requestResult ?? 'granted'),
    listen: async () => outcomes[Math.min(index++, outcomes.length - 1)] ?? { kind: 'timeout' },
    speak: async (text) => { opts.spoken?.push(text); },
    stop() {},
  };
}
