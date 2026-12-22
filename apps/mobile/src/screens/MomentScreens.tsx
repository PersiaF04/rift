import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ScrollView, StyleSheet } from 'react-native';
import { t } from '../i18n/index.ts';
import { RankUpCeremony } from '../moments/RankUpCeremony.tsx';
import { RiftOpenAlert } from '../moments/RiftOpenAlert.tsx';
import { destination, type ParamList } from '../navigation/linking.ts';
import { pushRoute } from '../navigation/pushRoute.ts';
import { copyFor, route, type RouteName } from '../navigation/routes.ts';
import { StateView } from '../states/StateView.tsx';
import { space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { useScreen } from './useScreen.ts';

type Props = NativeStackScreenProps<ParamList, RouteName>;

export function RiftWindowScreen({ navigation, route: nav }: Props) {
  const { color } = useTheme();
  const next = destination(nav.name, nav.params);
  const { state, retry } = useScreen(nav.name, nav.params?.state, nav.params);
  const [title, ...details] = state.kind === 'ready' && state.data.lines.length ? state.data.lines : ['Clear the desk'];
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      {state.kind === 'ready' ? (
        <RiftOpenAlert surface={state.data.surface} title={title} details={details} actionLabel={route(nav.name).primary?.label ?? 'Accept'}
          onAccept={() => next && pushRoute(navigation, next.name, next.params)} />
      ) : (
        <SystemPanel kicker={t('moment.systemStatus')}><StateView state={state} copy={copyFor(nav.name)} onAction={retry} /></SystemPanel>
      )}
    </ScrollView>
  );
}

export function RankUpScreen({ navigation, route: nav }: Props) {
  const { color } = useTheme();
  const next = destination(nav.name, nav.params);
  const { state, retry } = useScreen(nav.name, nav.params?.state);
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      {state.kind === 'ready' ? (
        <RankUpCeremony fromRank="E" toRank="D"
          before={{ discipline: 3, focus: 2, order: 4 }} after={{ discipline: 5, focus: 4, order: 7 }}
          onContinue={() => next && pushRoute(navigation, next.name, next.params)} />
      ) : (
        <SystemPanel kicker={t('moment.systemStatus')}><StateView state={state} copy={copyFor(nav.name)} onAction={retry} /></SystemPanel>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({ content: { flexGrow: 1, justifyContent: 'center', gap: space[4], padding: space[4] } });
