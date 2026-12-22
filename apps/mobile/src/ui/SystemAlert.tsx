import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useAnnounce } from '../a11y/useAnnounce.ts';
import { useSfx } from '../sound/useSfx.ts';
import { space } from '../theme/tokens.ts';
import { PrimaryButton } from './Button.tsx';
import { alertAnnouncement } from './primitives.ts';
import { SystemPanel } from './SystemPanel.tsx';
import { Text } from './Text.tsx';
type Props = {
  title: string; body?: string; kicker?: string;
  actionLabel?: string; onAction?: () => void;
};
export function SystemAlert({ title, body, kicker = 'SYSTEM', actionLabel, onAction }: Props) {
  const { play } = useSfx();
  const announcement = alertAnnouncement(title, kicker);
  useAnnounce(announcement, { onMount: true });
  useEffect(() => { play('notice-alert'); }, [title, play]);
  return (
    <View accessible accessibilityRole="alert" accessibilityLiveRegion="polite" accessibilityLabel={announcement} style={styles.wrap}>
      <SystemPanel kicker={kicker} title={title} accent>
        {body ? <Text muted>{body}</Text> : null}
        {actionLabel && onAction ? <PrimaryButton label={actionLabel} onPress={onAction} /> : null}
      </SystemPanel>
    </View>
  );
}
const styles = StyleSheet.create({ wrap: { alignSelf: 'stretch', gap: space[2] } });
