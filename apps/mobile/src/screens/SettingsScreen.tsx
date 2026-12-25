import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ScrollView, StyleSheet } from 'react-native';

import { t } from '../i18n/index.ts';
import { opener, type ParamList } from '../navigation/linking.ts';
import type { RouteName } from '../navigation/routes.ts';
import { useSfx } from '../sound/useSfx.ts';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { ListRow } from '../ui/ListRow.tsx';
import { SwitchRow } from '../ui/SwitchRow.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';

type SettingsLink = {
  route: 'KeeperSettings' | 'ProfileSetup' | 'Privacy' | 'Paywall';
  titleKey: 'settings.keeperTitle' | 'settings.profileTitle' | 'settings.privacyTitle' | 'settings.subscriptionTitle';
  subKey: 'settings.keeperSub' | 'settings.profileSub' | 'settings.privacySub' | 'settings.subscriptionSub';
};

const links: readonly SettingsLink[] = [
  { route: 'KeeperSettings', titleKey: 'settings.keeperTitle', subKey: 'settings.keeperSub' },
  { route: 'ProfileSetup', titleKey: 'settings.profileTitle', subKey: 'settings.profileSub' },
  { route: 'Paywall', titleKey: 'settings.subscriptionTitle', subKey: 'settings.subscriptionSub' },
  { route: 'Privacy', titleKey: 'settings.privacyTitle', subKey: 'settings.privacySub' },
];

// S22: System preferences hub — global audio mute plus links to Keeper, Profile, and Privacy screens.
export function SettingsScreen({ navigation }: NativeStackScreenProps<ParamList, RouteName>) {
  const { color } = useTheme();
  const { muted, setMuted } = useSfx();
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <SystemPanel kicker={t('settings.kicker')} title={t('settings.title')} accent>
        <SwitchRow label={t('route.Settings.primary')} value={!muted} onValueChange={(on) => { void setMuted(!on); }}
          note={t(muted ? 'settings.soundsMuted' : 'settings.soundsOn')} />
      </SystemPanel>
      <SystemPanel kicker={t('settings.accountKicker')} title={t('settings.accountTitle')}>
        {links.map((item) => (
          <ListRow
            key={item.route}
            title={t(item.titleKey)}
            subtitle={t(item.subKey)}
            trailingLabel={t('settings.open')}
            trailing={<Text variant="caption" style={{ color: color.action }}>{t('settings.open')}</Text>}
            onPress={() => opener(navigation).push(item.route)}
          />
        ))}
      </SystemPanel>
    </ScrollView>
  );
}

const styles = StyleSheet.create({ content: { flexGrow: 1, gap: space[4], padding: space[4], paddingBottom: space[6] } });
