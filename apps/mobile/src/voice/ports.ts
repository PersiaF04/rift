// Injected voice I/O ports for hands-busy play (E7.R2, E16.R3).
// Native speech recognition and TTS adapters plug in here; tests and replay mode use fakes.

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
