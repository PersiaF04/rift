import { ScrollView, StyleSheet } from 'react-native';

import { t } from '../i18n/index.ts';
import { useSfx } from '../sound/useSfx.ts';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { SwitchRow } from '../ui/SwitchRow.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';

// S22: System preferences — global audio mute persisted in AsyncStorage.
export function SettingsScreen() {
  const { color } = useTheme();
  const { muted, setMuted } = useSfx();
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      <SystemPanel kicker={t('settings.kicker')} title={t('settings.title')} accent>
        <SwitchRow label={t('route.Settings.primary')} value={!muted} onValueChange={(on) => { void setMuted(!on); }}
          note={t(muted ? 'settings.soundsMuted' : 'settings.soundsOn')} />
      </SystemPanel>
    </ScrollView>
  );
}

const styles = StyleSheet.create({ content: { flexGrow: 1, gap: space[4], padding: space[4] } });
