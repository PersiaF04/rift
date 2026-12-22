import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import type { AppealItem, InboxItem } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { routeForTarget } from '../notifications/deepLinks.ts';
import { provider } from '../providers/index.ts';
import { appealStatusLine, topAppealProofId } from '../result/inbox.ts';
import { StateView } from '../states/StateView.tsx';
import { border, radius, space, touchTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { useScreen } from './useScreen.ts';

// S21: push-mirror inbox (E11.R1, E11.R4) and appeal status list (#35).
export function InboxScreen({ navigation, route: nav }: NativeStackScreenProps<ParamList, RouteName>) {
  const { color } = useTheme();
  const { state, retry } = useScreen('Inbox', nav.params?.state, nav.params);
  const [items, setItems] = useState<InboxItem[]>([]);
  const [appeals, setAppeals] = useState<AppealItem[]>([]);
  useEffect(() => {
    if (state.kind !== 'ready') return;
    provider.getInbox().then((r) => r.ok && setItems(r.value));
    provider.getAppeals().then((r) => r.ok && setAppeals(r.value));
  }, [state.kind]);

  const open = (item: InboxItem) => { const d = routeForTarget(item.target); navigation.push(d.name, d.params); };
  const lead = items.find((i) => !i.read) ?? items[0];
  const topProofId = topAppealProofId(appeals);
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      {state.kind !== 'ready' ? <StateView state={state} copy={copyFor('Inbox')} onAction={retry} /> : (
        <View style={styles.list}>
          {items.map((item) => (
            <Pressable key={item.id} onPress={() => open(item)} accessibilityRole="button"
              accessibilityLabel={t(item.read ? 'inbox.itemLabel' : 'inbox.itemLabelUnread', { title: item.title, body: item.body })}
              style={[styles.card, { backgroundColor: color.surface, borderColor: color.border }]}>
              <Text variant="label">{item.read ? item.title : t('inbox.unread', { title: item.title })}</Text>
              <Text muted>{item.body}</Text>
            </Pressable>
          ))}
          {appeals.map((appeal) => {
            const line = appealStatusLine(appeal);
            return (
              <Pressable key={appeal.appealId} onPress={() => navigation.push('Result', { proofId: appeal.proofId })}
                accessibilityRole="button" accessibilityLabel={line}
                style={[styles.card, { backgroundColor: color.surface, borderColor: color.border }]}>
                <Text>{line}</Text>
              </Pressable>
            );
          })}
          {lead ? <Button label={t('route.Inbox.primary')} onPress={() => open(lead)} />
            : topProofId ? <Button label={t('route.Inbox.primary')} onPress={() => navigation.push('Result', { proofId: topProofId })} /> : null}
          <Button label={t('inbox.settings')} variant="secondary" onPress={() => navigation.push('NotificationSettings')} />
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { gap: space[4], padding: space[4] }, list: { gap: space[3] },
  card: { minHeight: touchTarget, minWidth: touchTarget, padding: space[3], gap: space[1], borderWidth: border.thin, borderRadius: radius.sm },
});
