import { ScrollView, StyleSheet } from 'react-native';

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
      <SystemPanel kicker="S22 // SETTINGS" title="System preferences" accent>
        <SwitchRow label="System sounds" value={!muted} onValueChange={(on) => { void setMuted(!on); }}
          note={muted ? 'Muted. All interface cues are silent.' : 'On. Interface cues and light haptics play.'} />
      </SystemPanel>
    </ScrollView>
  );
}

const styles = StyleSheet.create({ content: { flexGrow: 1, gap: space[4], padding: space[4] } });
