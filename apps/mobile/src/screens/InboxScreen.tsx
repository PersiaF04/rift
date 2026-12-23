import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import type { AppealItem, Household, InboxItem } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import { opener, type ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { unreadSummary } from '../notifications/inbox.ts';
import { provider } from '../providers/index.ts';
import { groupInboxRows, type InboxRow } from '../result/inbox.ts';
import { StateView } from '../states/StateView.tsx';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button, PrimaryButton } from '../ui/Button.tsx';
import { ListRow } from '../ui/ListRow.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';
import { useScreen } from './useScreen.ts';

// S21: Keeper Inbox with grouped actionable rows (spot-checks, rota swaps, appeals, notices).
export function InboxScreen({ navigation, route: nav }: NativeStackScreenProps<ParamList, RouteName>) {
  const { color } = useTheme();
  const { state, retry } = useScreen('Inbox', nav.params?.state, nav.params);
  const [items, setItems] = useState<InboxItem[]>([]);
  const [appeals, setAppeals] = useState<AppealItem[]>([]);
  const [household, setHousehold] = useState<Household | null>(null);
  useEffect(() => {
    if (state.kind !== 'ready') return;
    let live = true;
    provider.getInbox().then((r) => live && r.ok && setItems(r.value));
    provider.getAppeals().then((r) => live && r.ok && setAppeals(r.value));
    provider.getHousehold().then((r) => live && r.ok && setHousehold(r.value));
    return () => { live = false; };
  }, [state.kind]);

  const groups = groupInboxRows(items, appeals, household);
  const lead = groups[0]?.rows[0];
  const open = (row: InboxRow) => opener(navigation).push(row.target.name, row.target.params);
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <SystemPanel kicker={t('inbox.kicker')} accent={state.kind === 'ready'}>
        {state.kind !== 'ready' ? <StateView state={state} copy={copyFor('Inbox')} onAction={retry} /> : (
          <View style={styles.groups}>
            {items.length > 0 ? <Text variant="caption" muted>{unreadSummary(items)}</Text> : null}
            {groups.map((group) => (
              <View key={group.id} style={styles.group}>
                <Text variant="caption" muted accessibilityRole="header">{group.title}</Text>
                {group.rows.map((row) => (
                  <ListRow
                    key={row.id}
                    title={row.title}
                    subtitle={row.subtitle}
                    trailingLabel={row.actionLabel}
                    onPress={() => open(row)}
                    trailing={<Text variant="label" style={{ color: color.action }}>{row.actionLabel}</Text>}
                  />
                ))}
              </View>
            ))}
          </View>
        )}
      </SystemPanel>
      {state.kind === 'ready' && lead ? <PrimaryButton label={lead.actionLabel} onPress={() => open(lead)} /> : null}
      <Button label={t('inbox.settings')} variant="secondary" onPress={() => navigation.push('NotificationSettings')} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, gap: space[4], padding: space[4], paddingBottom: space[6] },
  groups: { gap: space[4] },
  group: { gap: space[2] },
});
