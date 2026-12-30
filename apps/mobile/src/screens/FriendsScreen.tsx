import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useAnnounce } from '../a11y/useAnnounce.ts';
import { createKeyFactory } from '../api/idempotency.ts';
import type { BoardScope, Duel, DuelAction, IdempotencyKey, SocialBoard } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { provider } from '../providers/index.ts';
import { afterMove, challengeAfterMove, duelMoves, moveNote, withDuel } from '../social/duel-respond.ts';
import { afterChallenge, boardLines, challengeable, challengeView, duelLine, type ChallengeState } from '../social/social.ts';
import { StateView } from '../states/StateView.tsx';
import type { ScreenState } from '../states/screenState.ts';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';
import { previewState } from './load.ts';
const newKey = createKeyFactory(randomUUID);
type Friend = SocialBoard['friends'][number];
type ChallengeView = ReturnType<typeof challengeView>;
type Opponent = Pick<Friend, 'id' | 'name'>;

function ScopeToggle({ scope, onScope }: { scope: BoardScope; onScope: (s: BoardScope) => void }) {
  return (
    <View style={styles.row}>
      <Button label={t(scope === 'friends' ? 'friends.scopeFriendsShown' : 'friends.scopeFriends')} variant="secondary" onPress={() => onScope('friends')} />
      <Button label={t(scope === 'household' ? 'friends.scopeHouseholdShown' : 'friends.scopeHousehold')} variant="secondary" onPress={() => onScope('household')} />
    </View>
  );
}

function BoardSection({ board, scope }: { board: SocialBoard; scope: BoardScope }) {
  if (scope === 'friends' && !board.friends.length) return <View style={styles.section}><Text muted>{t('friends.noFriends', { handle: board.inviteHandle })}</Text></View>;
  const rows = scope === 'household' ? board.householdBoard : board.friendsBoard;
  return <View style={styles.section}>{boardLines(rows, scope, board.resetsAt).map((l) => <Text key={l}>{l}</Text>)}</View>;
}

type DuelsProps = { duels: SocialBoard['duels']; sent: ReadonlySet<string>; busy: boolean; onMove: (d: Duel, a: DuelAction) => void };
// Each row offers the §5 moves its state allows (duel-respond.ts); one move at a time.
function DuelsSection({ duels, sent, busy, onMove }: DuelsProps) {
  return (
    <View style={styles.section}>
      <Text variant="label">{t('friends.weeklyDuels')}</Text>
      {duels.length ? duels.map((d) => (
        <View key={d.duelId} style={styles.section}>
          <Text>{duelLine(d)}</Text>
          {duelMoves(d, sent.has(d.duelId)).map((a) => <Button key={a} variant="secondary" label={t(`friends.duel.${a}`)} disabled={busy} onPress={() => onMove(d, a)} />)}
        </View>
      )) : <Text muted>{t('friends.noDuels')}</Text>}
    </View>
  );
}

type ChallengeProps = {
  challenge: ChallengeState; view: ChallengeView; available: Friend[];
  onPick: (id: string | undefined) => void; onSend: (f: Opponent) => void; onCancel: () => void;
};
// Pick an opponent, send, or retry a failed send; the first tap opens the picker on the first friend.
function ChallengeControls({ challenge, view, available, onPick, onSend, onCancel }: ChallengeProps) {
  if (challenge.kind === 'picking') {
    return (
      <View style={styles.section}>
        {available.map((f) => <Button key={f.id} variant="secondary" label={`${f.name} (${f.handle})${challenge.selectedId === f.id ? t('friends.selectedSuffix') : ''}`}
          onPress={() => onPick(f.id)} />)}
        <Button label={view.action!} onPress={() => { const f = available.find((x) => x.id === challenge.selectedId); if (f) onSend(f); }} />
        <Button label={t('common.cancel')} variant="secondary" onPress={onCancel} />
      </View>
    );
  }
  if (challenge.kind === 'failed') return <Button label={view.action!} onPress={() => onSend({ id: challenge.opponentId, name: challenge.opponentName })} />;
  return (
    <Button label={challenge.kind === 'sending' ? view.action! : t('route.Friends.primary')} disabled={view.busy || !available.length}
      onPress={() => onPick(available[0]?.id)} />
  );
}

// S20: friends, household/friends weekly leaderboards and weekly XP duel challenge flow.
export function FriendsScreen({ route: nav }: NativeStackScreenProps<ParamList, RouteName>) {
  const { color } = useTheme();
  const preview = previewState(nav.params?.state) as ScreenState<SocialBoard> | undefined;
  const [state, setState] = useState<ScreenState<SocialBoard>>(preview ?? { kind: 'loading' });
  const [inviteHandle, setInviteHandle] = useState('');
  const [scope, setScope] = useState<BoardScope>('friends');
  const [challenge, setChallenge] = useState<ChallengeState>({ kind: 'idle' });
  const key = useRef<IdempotencyKey | null>(null);
  const [sent, setSent] = useState<ReadonlySet<string>>(new Set());
  const [moving, setMoving] = useState(false), [movedNote, setMovedNote] = useState<string>();
  const moveKeys = useRef(new Map<string, IdempotencyKey>()); // one key per duel and move, reused on a retry
  const load = useCallback(async () => {
    if (preview) return setState(preview);
    setState({ kind: 'loading' });
    const r = await provider.getSocial();
    if (!r.ok) return setState(r.error.kind === 'offline' ? { kind: 'offline' } : { kind: 'error', retryable: r.error.kind === 'unavailable' || r.error.kind === 'rate_limited' });
    setInviteHandle(r.value.inviteHandle);
    if (!r.value.friends.length && r.value.householdBoard.length) setScope('household');
    setState(r.value.friends.length || r.value.householdBoard.length ? { kind: 'ready', data: r.value } : { kind: 'empty' });
  }, [preview]);
  useEffect(() => { load(); }, [load]);
  const view = challengeView(challenge);
  useAnnounce(movedNote ?? view.note);
  if (state.kind !== 'ready') return <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}><SystemPanel kicker={t('friends.kicker')}><StateView state={state} copy={copyFor('Friends')} onAction={load} />{state.kind === 'empty' && inviteHandle ? <Text variant="label">{t('friends.yourHandle', { handle: inviteHandle })}</Text> : null}</SystemPanel></ScrollView>;
  const board = state.data, available = challengeable(board.friends, board.duels);
  const send = async (opponentId: string, opponentName: string) => {
    key.current ??= newKey(); // made on first tap; retries of this challenge reuse it
    setMovedNote(undefined); // the challenge's own note speaks now
    setChallenge({ kind: 'sending', opponentName });
    const r = await provider.challengeDuel(opponentId, key.current);
    setChallenge(afterChallenge(r, opponentId, opponentName));
    if (!r.ok) return;
    setSent((s) => new Set(s).add(r.value.duelId));
    const duel = r.value;
    setState((s) => (s.kind === 'ready' ? { kind: 'ready', data: { ...s.data, duels: withDuel(s.data.duels, duel) } } : s));
  };
  const move = async (duel: Duel, action: DuelAction) => {
    const id = `${duel.duelId}:${action}`, k = moveKeys.current.get(id) ?? newKey();
    moveKeys.current.set(id, k);
    setMoving(true);
    const r = await provider.respondDuel(duel.duelId, action, k);
    setMoving(false);
    setMovedNote(moveNote(r, action, duel.opponentName));
    if (!r.ok) return;
    moveKeys.current.delete(id);
    setChallenge((c) => challengeAfterMove(c, duel.duelId));
    setState((s) => (s.kind === 'ready' ? { kind: 'ready', data: { ...s.data, duels: afterMove(s.data.duels, r.value) } } : s));
  };
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <SystemPanel kicker={t('friends.kicker')} title={t('friends.boardsTitle')} accent>
      <ScopeToggle scope={scope} onScope={setScope} />
      <BoardSection board={board} scope={scope} />
      <DuelsSection duels={board.duels} sent={sent} busy={moving} onMove={move} />
      {movedNote ? <Text variant="caption" muted accessibilityLiveRegion="polite">{movedNote}</Text> : null}
      {view.title ? <Text variant="label">{view.title}</Text> : null}
      {view.note ? <Text variant="caption" muted accessibilityLiveRegion="polite">{view.note}</Text> : null}
      <ChallengeControls challenge={challenge} view={view} available={available} onSend={(f) => send(f.id, f.name)}
        onPick={(id) => { key.current = null; if (id !== undefined) setChallenge({ kind: 'picking', selectedId: id }); }}
        onCancel={() => { key.current = null; setChallenge({ kind: 'idle' }); }} />
      </SystemPanel>
    </ScrollView>
  );
}
const styles = StyleSheet.create({ content: { gap: space[4], padding: space[4] }, row: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }, section: { gap: space[2] } });
