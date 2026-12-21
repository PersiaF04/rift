import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { createKeyFactory } from '../api/idempotency.ts';
import type { IdempotencyKey, LeaderboardScope, SocialSnapshot } from '../api/types.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { provider } from '../providers/index.ts';
import { afterChallenge, challengeView, duelLine, eligibleOpponents, rankEntries, type Challenge } from '../social/social.ts';
import { StateView } from '../states/StateView.tsx';
import type { ScreenState } from '../states/screenState.ts';
import { border, radius, space, touchTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { previewState } from './load.ts';

type Props = NativeStackScreenProps<ParamList, RouteName>;
const newKey = createKeyFactory(randomUUID);
const scopes: readonly { id: LeaderboardScope; label: string }[] = [{ id: 'friends', label: 'Friends' }, { id: 'household', label: 'Household' }];

// S20: friends, household/friends weekly leaderboards, invite empty state and duel challenge flow.
export function FriendsScreen({ route: nav }: Props) {
  const { color } = useTheme();
  const [state, setState] = useState<ScreenState<SocialSnapshot>>({ kind: 'loading' });
  const [scope, setScope] = useState<LeaderboardScope>('friends');
  const [selectedId, setSelectedId] = useState<string>();
  const [challenge, setChallenge] = useState<Challenge>({ kind: 'idle' });
  const [inviteShown, setInviteShown] = useState(false);
  const keyRef = useRef<IdempotencyKey | null>(null);

  const load = useCallback(() => {
    const forced = previewState(nav.params?.state);
    if (forced) return setState(forced as ScreenState<SocialSnapshot>);
    setState({ kind: 'loading' });
    provider.getSocial().then((r) => {
      if (!r.ok) return setState(r.error.kind === 'offline' ? { kind: 'offline' } : { kind: 'error', retryable: r.error.kind === 'unavailable' || r.error.kind === 'rate_limited' });
      setState(r.value.friends.length || r.value.duels.length ? { kind: 'ready', data: r.value } : { kind: 'empty' });
    });
  }, [nav.params?.state]);

  useEffect(load, [load]);

  if (state.kind !== 'ready') {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: color.ground }]} edges={['bottom']}>
        <ScrollView contentContainerStyle={styles.content}>
          <StateView state={state} copy={copyFor(nav.name)} onAction={state.kind === 'empty' ? () => setInviteShown(true) : load} />
          {state.kind === 'empty' && inviteShown ? (
            <View style={[styles.card, { backgroundColor: color.surface, borderColor: color.border }]} accessibilityLiveRegion="polite">
              <Text variant="label">Invite code: RIFT-F9K2</Text>
              <Text variant="caption" muted>Share this code or your handle so friends can join your weekly board.</Text>
            </View>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    );
  }

  const social = state.data;
  const ranked = rankEntries(social.leaderboards[scope]);
  const opponents = eligibleOpponents(social.friends, social.duels);
  const target = opponents.find((f) => f.id === selectedId) ?? opponents[0];
  const view = challengeView(challenge, target?.name);

  const sendChallenge = async () => {
    if (!target) return;
    keyRef.current ??= newKey();
    setChallenge({ kind: 'sending', opponentName: target.name });
    const res = await provider.challengeDuel(target.id, keyRef.current);
    setChallenge(afterChallenge(res));
    if (res.ok) { keyRef.current = null; setState({ kind: 'ready', data: { ...social, duels: [...social.duels, res.value] } }); }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: color.ground }]} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text variant="caption" muted>Weekly reset: {social.resetsAt.slice(0, 10)} · Invite code {social.inviteCode}</Text>
        <View style={styles.tabs} accessibilityRole="tablist">
          {scopes.map((s) => {
            const active = scope === s.id;
            return (
              <Pressable key={s.id} accessibilityRole="tab" accessibilityState={{ selected: active }}
                accessibilityLabel={`${s.label} leaderboard`} onPress={() => setScope(s.id)}
                style={[styles.tab, { borderColor: active ? color.action : color.border, borderWidth: active ? border.thick : border.thin, backgroundColor: active ? color.action : color.surface }]}>
                <Text variant="label" style={{ color: active ? color.onAction : color.text }}>{s.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.section}>
          <Text variant="title">{scope === 'friends' ? 'Friends board' : 'Household board'}</Text>
          {ranked.map((e) => (
            <View key={e.playerId} style={[styles.row, { backgroundColor: color.surface, borderColor: color.border }]}>
              <Text variant="label">#{e.rank} {e.name}{e.isMe ? ' (you)' : ''}</Text>
              <Text variant="caption" muted>{e.weeklyXp} XP</Text>
            </View>
          ))}
        </View>
        <View style={styles.section}>
          <Text variant="title">Weekly duels</Text>
          {social.duels.length ? social.duels.map((d) => (
            <View key={d.id} style={[styles.card, { backgroundColor: color.surface, borderColor: color.border }]}><Text>{duelLine(d)}</Text></View>
          )) : <Text muted>No duels yet this week.</Text>}
        </View>
        {opponents.length ? (
          <View style={styles.section}>
            <Text variant="title">Pick an opponent</Text>
            {opponents.map((f) => {
              const chosen = target?.id === f.id;
              return (
                <Pressable key={f.id} accessibilityRole="radio" accessibilityState={{ selected: chosen }}
                  accessibilityLabel={`Challenge ${f.name}, ${f.handle}, ${f.privacy} privacy`}
                  onPress={() => { setSelectedId(f.id); keyRef.current = null; setChallenge({ kind: 'idle' }); }}
                  style={[styles.row, { backgroundColor: color.surface, borderColor: chosen ? color.action : color.border, borderWidth: chosen ? border.thick : border.thin }]}>
                  <Text variant="label">{f.name} ({f.handle})</Text>
                  <Text variant="caption" muted>{chosen ? 'Selected' : f.privacy}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </ScrollView>
      <View style={[styles.footer, { backgroundColor: color.surface, borderColor: color.border }]}>
        {view.note ? <Text variant="caption" muted accessibilityLiveRegion="polite">{view.note}</Text> : null}
        <Button label={view.action} disabled={!target || view.busy} onPress={sendChallenge} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 }, content: { gap: space[4], padding: space[4] }, tabs: { flexDirection: 'row', gap: space[2] },
  tab: { flex: 1, minHeight: touchTarget, minWidth: touchTarget, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, paddingHorizontal: space[3] },
  section: { gap: space[2] }, card: { gap: space[1], padding: space[3], borderWidth: border.thin, borderRadius: radius.sm },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: touchTarget, minWidth: touchTarget, padding: space[3], borderWidth: border.thin, borderRadius: radius.sm },
  footer: { gap: space[2], padding: space[4], borderTopWidth: border.thin },
});
