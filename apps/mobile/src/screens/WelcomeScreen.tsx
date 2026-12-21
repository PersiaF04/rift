import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ScrollView, StyleSheet, View } from 'react-native';

import { t } from '../i18n/index.ts';
import { parseScale, type ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { StateView } from '../states/StateView.tsx';
import { border, space } from '../theme/tokens.ts';
import { ThemeOverride, useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { welcomeContent } from './content.ts';
import { useScreen } from './useScreen.ts';

type Props = NativeStackScreenProps<ParamList, RouteName>;

// S1: up to three welcome steps, one primary button each, and a skip into the tutorial Rift.
export function WelcomeScreen({ navigation, route: nav }: Props) {
  const { color, textScale } = useTheme();
  const scale = parseScale(nav.params?.scale);
  const { step, n, m, title, body, primary, next, secondary, skip: target } = welcomeContent(nav.name, nav.params?.page);
  const { state, retry } = useScreen(nav.name, nav.params?.state);
  const skip = () => navigation.push(target.name, target.params);
  return (
    <ThemeOverride value={{ textScale: scale ?? textScale }}>
      <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
        {step && n && m ? (
          <View style={styles.stepGroup}>
            <Text variant="caption" muted accessibilityLabel={step}>{step}</Text>
            <View accessible accessibilityRole="progressbar" accessibilityLabel={step}
              accessibilityValue={{ min: 1, max: m, now: n }} style={styles.track}>
              {Array.from({ length: m }, (_, i) => (
                <View key={i} style={[styles.segment, {
                  backgroundColor: i < n ? color.action : 'transparent',
                  borderColor: i < n ? color.action : color.border,
                }]} />
              ))}
            </View>
          </View>
        ) : null}
        {state.kind === 'ready' ? (
          <>
            <Text variant="display">{title}</Text>
            {body ? <Text muted>{body}</Text> : null}
            <Button label={primary} disabled={!next}
              onPress={() => next && navigation.push(next.name, scale ? { ...next.params, scale } : next.params)} />
            <Button variant="secondary" label={secondary} onPress={skip} />
          </>
        ) : (
          <>
            <StateView state={state} copy={copyFor(nav.name)} onAction={retry} />
            {state.kind === 'offline' ? <Button label={t('welcome.offlinePlay')} onPress={skip} /> : null}
          </>
        )}
      </ScrollView>
    </ThemeOverride>
  );
}

const styles = StyleSheet.create({
  content: { gap: space[4], padding: space[4], paddingBottom: space[8] },
  stepGroup: { gap: space[2] },
  track: { flexDirection: 'row', gap: space[2] },
  segment: { flex: 1, height: space[1], borderWidth: border.thin },
});
