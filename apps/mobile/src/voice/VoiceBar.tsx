import { randomUUID } from 'expo-crypto';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { createKeyFactory } from '../api/idempotency.ts';
import type { RouteName } from '../navigation/routes.ts';
import { provider } from '../providers/index.ts';
import { border, radius, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { parseVoiceCommand, voicePhrasesFor } from './commands.ts';
import { silentSpeechOut, unavailableSpeechIn, type ListenError, type ListenResult, type SpeechInPort, type SpeechOutPort } from './ports.ts';
import { listenErrorLine } from './recall.ts';
import { createVoiceSession, type VoiceSnapshot } from './session.ts';

type Props = { route: RouteName; onPrimary?: () => void; speechIn?: SpeechInPort; speechOut?: SpeechOutPort };
const newKey = createKeyFactory(randomUUID);

type Recognition = {
  lang: string; interimResults: boolean; maxAlternatives: number;
  onresult?: (e: { results: { 0?: { 0?: { transcript?: string } } } }) => void;
  onerror?: (e: { error?: string }) => void;
  onend?: () => void;
  start(): void; stop(): void;
};
const browserSpeechIn = (): SpeechInPort => {
  const g = globalThis as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  const Ctor = g.SpeechRecognition ?? g.webkitSpeechRecognition;
  if (!Ctor) return unavailableSpeechIn;
  let active: Recognition | undefined, done: ((r: ListenResult) => void) | undefined;
  const finish = (r: ListenResult) => { const fn = done; done = undefined; active = undefined; fn?.(r); };
  const mapErr = (e?: string): ListenError => (e === 'not-allowed' || e === 'service-not-allowed' ? 'denied' : e === 'network' ? 'offline' : 'timeout');
  return {
    listen: () => new Promise<ListenResult>((resolve) => {
      const rec = new Ctor(); rec.lang = 'en-US'; rec.interimResults = false; rec.maxAlternatives = 1;
      active = rec; done = resolve;
      rec.onresult = (e) => finish({ ok: true, transcript: e.results[0]?.[0]?.transcript ?? '' });
      rec.onerror = (e) => finish({ ok: false, error: mapErr(e.error) });
      rec.onend = () => finish({ ok: false, error: 'timeout' });
      rec.start();
    }),
    stop() { active?.stop(); finish({ ok: false, error: 'timeout' }); },
  };
};

const browserSpeechOut = (): SpeechOutPort => {
  const g = globalThis as { speechSynthesis?: { speak(u: unknown): void; cancel(): void }; SpeechSynthesisUtterance?: new (t: string) => { onend?: () => void; onerror?: () => void } };
  if (!g.speechSynthesis || !g.SpeechSynthesisUtterance) return silentSpeechOut;
  const synth = g.speechSynthesis, Utterance = g.SpeechSynthesisUtterance;
  let done: (() => void) | undefined;
  const finish = () => { const fn = done; done = undefined; fn?.(); };
  return {
    speak: (text) => new Promise<void>((resolve) => {
      finish(); synth.cancel(); done = resolve;
      const u = new Utterance(text); u.onend = finish; u.onerror = finish;
      synth.speak(u);
    }),
    stop() { synth.cancel(); finish(); },
  };
};

// Hands-busy voice control bar with always-on live captions (E7.R2, E16.R2, E16.R3).
export function VoiceBar({ route, onPrimary, speechIn, speechOut }: Props) {
  const { color } = useTheme();
  const [snap, setSnap] = useState<VoiceSnapshot>({
    phase: 'idle', handsBusy: false, accepted: false, recallStep: 0, answers: [], captions: [],
  });
  const sessionRef = useRef<ReturnType<typeof createVoiceSession> | null>(null);
  const inRef = useRef<SpeechInPort | null>(null);
  useEffect(() => () => { sessionRef.current?.stop(); inRef.current?.stop(); }, []);

  const cue = voicePhrasesFor(route)[0];
  const caption = snap.captions.at(-1) ?? (cue ? `Voice ready. Say "${cue}" or start hands-busy Recall.` : 'Voice ready.');
  const getIn = () => (inRef.current ??= speechIn ?? browserSpeechIn());
  const toggleHandsBusy = () => {
    if (snap.handsBusy) { sessionRef.current?.stop(); return; }
    sessionRef.current?.stop();
    const s = createVoiceSession({
      provider, speechIn: getIn(), speechOut: speechOut ?? browserSpeechOut(), newKey, onUpdate: setSnap,
    });
    sessionRef.current = s;
    void s.runHandsBusy();
  };

  return (
    <View style={[styles.box, {
      backgroundColor: color.surface, borderColor: snap.handsBusy ? color.action : color.border,
      borderWidth: snap.handsBusy ? border.thick : border.thin,
    }]}>
      <Text variant="label">{snap.handsBusy ? 'Hands-busy voice: On' : 'Hands-busy voice: Off'}</Text>
      <Text variant="caption" muted accessibilityLiveRegion="polite" accessibilityRole="text">{caption}</Text>
      {cue ? <Text variant="caption" muted>{`Voice cue: "${cue}"`}</Text> : null}
      <View style={styles.actions}>
        <Button variant={snap.handsBusy ? 'primary' : 'secondary'}
          label={snap.handsBusy ? 'Stop hands-busy' : 'Hands-busy Recall'}
          hint="Starts or stops the spoken Rift and Recall loop with live captions"
          onPress={toggleHandsBusy} />
        {cue && onPrimary ? (
          <Button variant="secondary" label={`Say "${cue}"`}
            hint="Runs this screen's primary voice command" onPress={onPrimary} />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: space[2], padding: space[3], borderRadius: radius.sm },
  actions: { gap: space[2] },
});
