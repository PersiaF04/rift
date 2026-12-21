import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { KIND_LABEL, type DeepLinkTarget } from '../notifications/deepLinks.ts';
import {
  inboxCopy, inboxItemTarget, inboxRowLabel, selectDefaultItem, unreadCount,
  type InboxItem, type InboxState,
} from '../notifications/inbox.ts';
import { StateView } from '../states/StateView.tsx';
import { border, radius, space, touchTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';

type Props = {
  state: InboxState;
  onOpen: (target: DeepLinkTarget, item: InboxItem) => void;
  onRetry?: () => void;
};

// S21: Inbox — one primary action ("Open") in a thumb-reachable footer, plus designed
// empty ("All clear"), loading, error and offline/cached states.
export function InboxScreen({ state, onOpen, onRetry }: Props) {
  const { color } = useTheme();
  const items = state.kind === 'ready' ? state.data : state.kind === 'offline' ? (state.cached ?? []) : [];
  const [selectedId, setSelectedId] = useState<string | null>(() => selectDefaultItem(items));

  useEffect(() => {
    if (!selectedId || !items.some((i) => i.eventId === selectedId)) setSelectedId(selectDefaultItem(items));
  }, [items, selectedId]);

  const selected = items.find((i) => i.eventId === selectedId) ?? null;
  const target = selected ? inboxItemTarget(selected) : null;
  const unread = unreadCount(items);
  const showList = (state.kind === 'ready' && items.length > 0) || (state.kind === 'offline' && items.length > 0);
  const stateViewKind = state.kind === 'ready' && items.length === 0 ? ({ kind: 'empty' } as const) : state;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: color.ground }]} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text variant="title">Inbox</Text>
          {showList ? <Text variant="caption" muted>{unread === 0 ? 'All read' : `${unread} unread`}</Text> : null}
        </View>
        {state.kind === 'offline' && items.length > 0 ? (
          <View accessible accessibilityRole="alert" style={[styles.banner, { borderColor: color.border, backgroundColor: color.surface }]}>
            <Text variant="label">{inboxCopy.offline.title}</Text>
            <Text variant="caption" muted>{inboxCopy.offline.body}</Text>
          </View>
        ) : null}
        {showList ? items.map((item) => {
          const isSelected = item.eventId === selectedId;
          return (
            <Pressable key={item.eventId} accessibilityRole="button" accessibilityLabel={inboxRowLabel(item)}
              accessibilityState={{ selected: isSelected }} onPress={() => setSelectedId(item.eventId)}
              style={[styles.row, {
                backgroundColor: color.surface,
                borderColor: isSelected ? color.action : color.border,
                borderWidth: isSelected ? border.thick : border.thin,
              }]}>
              <View style={styles.meta}>
                <Text variant="caption" muted>{KIND_LABEL[item.kind]}</Text>
                <Text variant="caption" muted>{item.read ? 'Read' : 'Unread'}</Text>
              </View>
              <Text variant="label">{item.title}</Text>
              <Text variant="caption" muted>{item.body}</Text>
            </Pressable>
          );
        }) : stateViewKind.kind !== 'ready' ? (
          <StateView state={stateViewKind} copy={inboxCopy} onAction={onRetry} />
        ) : null}
      </ScrollView>
      {showList ? (
        <View style={[styles.footer, { borderTopColor: color.border, backgroundColor: color.ground }]}>
          <Button label="Open" disabled={!selected || !target}
            onPress={() => selected && target && onOpen(target, selected)} />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { gap: space[3], padding: space[4] },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: space[2] },
  banner: { borderWidth: border.thin, borderRadius: radius.sm, padding: space[3], gap: space[1] },
  row: { minHeight: touchTarget, minWidth: touchTarget, borderRadius: radius.sm, padding: space[3], gap: space[1] },
  meta: { flexDirection: 'row', justifyContent: 'space-between', gap: space[2] },
  footer: { borderTopWidth: border.thin, padding: space[4] },
});
