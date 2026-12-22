import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import type { InboxItem } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { routeForTarget } from '../notifications/deepLinks.ts';
import { provider } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import { border, radius, space, touchTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { useScreen } from './useScreen.ts';

// S21: push-mirror inbox (E11.R1, E11.R4). One primary action opens the latest unread target.
export function InboxScreen({ navigation, route: nav }: NativeStackScreenProps<ParamList, RouteName>) {
  const { color } = useTheme();
  const { state, retry } = useScreen('Inbox', nav.params?.state, nav.params);
  const [items, setItems] = useState<InboxItem[]>([]);
  useEffect(() => { if (state.kind === 'ready') provider.getInbox().then((r) => r.ok && setItems(r.value)); }, [state.kind]);

  const open = (item: InboxItem) => { const d = routeForTarget(item.target); navigation.push(d.name, d.params); };
  const lead = items.find((i) => !i.read) ?? items[0];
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
          {lead ? <Button label={t('route.Inbox.primary')} onPress={() => open(lead)} /> : null}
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
