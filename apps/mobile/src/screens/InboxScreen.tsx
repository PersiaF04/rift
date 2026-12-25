import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import type { AppealItem, InboxItem } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { inboxRowLabel, kindLabel, rowAction, unreadSummary } from '../notifications/inbox.ts';
import { provider } from '../providers/index.ts';
import { appealStatusLine } from '../result/inbox.ts';
import { StateView } from '../states/StateView.tsx';
import { border, radius, space, touchTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';
import { useScreen } from './useScreen.ts';

// S21: push-mirror inbox (E11.R1, E11.R4) and appeal status list (#35) in a System
// window. Each row carries its one action: open the notice's target, or the appeal's
// Result. Notices and appeals get group captions only when both are on screen.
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

  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <SystemPanel kicker={t('inbox.kicker')}>
        {state.kind !== 'ready' ? <StateView state={state} copy={copyFor('Inbox')} onAction={retry} /> : (
          <View style={styles.list}>
            {items.length > 0 ? (
              <>
                <Text variant="caption" muted>{unreadSummary(items)}</Text>
                {appeals.length > 0 ? <Text variant="caption" muted>{t('inbox.noticesGroup')}</Text> : null}
                {items.map((item) => {
                  const action = rowAction(item);
                  return (
                    <Pressable key={item.id} onPress={() => navigation.push(action.name, action.params)} accessibilityRole="button"
                      accessibilityLabel={inboxRowLabel(item, false)}
                      style={[styles.card, { backgroundColor: color.surface, borderColor: color.border }]}>
                      <Text variant="caption" muted>{kindLabel(item.kind)}</Text>
                      <Text variant="label">{item.read ? item.title : t('inbox.unread', { title: item.title })}</Text>
                      <Text muted>{item.body}</Text>
                    </Pressable>
                  );
                })}
              </>
            ) : null}
            {appeals.length > 0 ? (
              <>
                {items.length > 0 ? <Text variant="caption" muted>{t('inbox.appealsGroup')}</Text> : null}
                {appeals.map((appeal) => {
                  const line = appealStatusLine(appeal);
                  return (
                    <Pressable key={appeal.appealId} onPress={() => navigation.push('Result', { proofId: appeal.proofId })}
                      accessibilityRole="button" accessibilityLabel={line}
                      style={[styles.card, { backgroundColor: color.surface, borderColor: color.border }]}>
                      <Text variant="caption" muted>{t('inbox.appealsGroup')}</Text>
                      <Text>{line}</Text>
                    </Pressable>
                  );
                })}
              </>
            ) : null}
            <Button label={t('inbox.settings')} variant="secondary" onPress={() => navigation.push('NotificationSettings')} />
          </View>
        )}
      </SystemPanel>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { gap: space[4], padding: space[4] }, list: { gap: space[3] },
  card: { minHeight: touchTarget, minWidth: touchTarget, padding: space[3], gap: space[1], borderWidth: border.thin, borderRadius: radius.sm },
});
