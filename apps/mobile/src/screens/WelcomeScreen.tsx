import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ScrollView, StyleSheet } from 'react-native';

import { t } from '../i18n/index.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { StateView } from '../states/StateView.tsx';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { Text } from '../ui/Text.tsx';
import { welcomeContent } from './content.ts';
import { useScreen } from './useScreen.ts';

type Props = NativeStackScreenProps<ParamList, RouteName>;

// S1: up to three welcome steps, one primary button each, and a skip into the tutorial Rift.
export function WelcomeScreen({ navigation, route: nav }: Props) {
  const { color } = useTheme();
  const { step, title, body, primary, next, secondary, skip: target } = welcomeContent(nav.name, nav.params?.page);
  const { state, retry } = useScreen(nav.name, nav.params?.state);
  const skip = () => navigation.push(target.name, target.params);
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      {step ? <Text variant="caption" muted accessibilityLabel={step}>{step}</Text> : null}
      {state.kind === 'ready' ? (
        <>
          <Text variant="display">{title}</Text>
          {body ? <Text muted>{body}</Text> : null}
          <Button label={primary} disabled={!next}
            onPress={() => next && navigation.push(next.name, next.params)} />
          <Button variant="secondary" label={secondary} onPress={skip} />
        </>
      ) : (
        <>
          <StateView state={state} copy={copyFor(nav.name)} onAction={retry} />
          {state.kind === 'offline' ? <Button label={t('welcome.offlinePlay')} onPress={skip} /> : null}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({ content: { gap: space[4], padding: space[4] } });
