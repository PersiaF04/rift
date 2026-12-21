// Speech I/O ports for voice-first play and hands-busy mode (E7.R2, E16.R3).
// Injected so tests and replay mode run deterministically without a mic or speaker.
// Every spoken line is also surfaced to captions (E16.R2: sound is never the only signal).

export type ListenError = 'denied' | 'unavailable' | 'timeout' | 'offline';
export type ListenResult = { ok: true; transcript: string } | { ok: false; error: ListenError };

export interface SpeechInPort {
  listen(): Promise<ListenResult>;
  stop(): void;
}

export interface SpeechOutPort {
  speak(text: string): Promise<void>;
  stop(): void;
}

export const silentSpeechOut: SpeechOutPort = { async speak() {}, stop() {} };
export const unavailableSpeechIn: SpeechInPort = {
  async listen() { return { ok: false, error: 'unavailable' }; },
  stop() {},
};

// Scripted adapter for replay mode and pure tests.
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
