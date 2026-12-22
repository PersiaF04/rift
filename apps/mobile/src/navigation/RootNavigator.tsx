import { NavigationContainer, DarkTheme, DefaultTheme, getPathFromState, getStateFromPath } from '@react-navigation/native';
import { createNativeStackNavigator, type NativeStackScreenProps } from '@react-navigation/native-stack';
import Constants from 'expo-constants';
import type { ComponentType } from 'react';
import { StyleSheet, View } from 'react-native';

import { AuthScreen } from '../screens/AuthScreen.tsx';
import { CameraPrimingScreen } from '../screens/CameraPrimingScreen.tsx';
import { EchoGalleryScreen } from '../screens/EchoGalleryScreen.tsx';
import { FriendsScreen } from '../screens/FriendsScreen.tsx';
import { HomeScreen } from '../screens/HomeScreen.tsx';
import { HouseholdScreen } from '../screens/HouseholdScreen.tsx';
import { InboxScreen } from '../screens/InboxScreen.tsx';
import { InviteScreen } from '../screens/InviteScreen.tsx';
import { KeeperSettingsScreen } from '../screens/KeeperSettingsScreen.tsx';
import { LedgerScreen } from '../screens/LedgerScreen.tsx';
import { LensScreen } from '../screens/LensScreen.tsx';
import { LinkedServicesScreen } from '../screens/LinkedServicesScreen.tsx';
import { RankUpScreen, RiftWindowScreen } from '../screens/MomentScreens.tsx';
import { NotificationSettingsScreen } from '../screens/NotificationSettingsScreen.tsx';
import { PaywallScreen } from '../screens/PaywallScreen.tsx';
import { PrivacyRoute } from '../screens/PrivacyScreen.tsx';
import { ProfileSetupScreen } from '../screens/ProfileSetupScreen.tsx';
import { ProofCaptureScreen } from '../screens/ProofCaptureScreen.tsx';
import { QuestEditorScreen } from '../screens/QuestEditorScreen.tsx';
import { QuestLibraryScreen } from '../screens/QuestLibraryScreen.tsx';
import { RankTrialScreen } from '../screens/RankTrialScreen.tsx';
import { ReportProblemScreen } from '../screens/ReportProblemScreen.tsx';
import { ResultScreen } from '../screens/ResultScreen.tsx';
import { RotaWeekScreen } from '../screens/RotaWeekScreen.tsx';
import { SettingsScreen } from '../screens/SettingsScreen.tsx';
import { SpotCheckScreen } from '../screens/SpotCheckScreen.tsx';
import { StatusScreen } from '../screens/StatusScreen.tsx';
import { StubScreen } from '../screens/StubScreen.tsx';
import { TutorialScreen } from '../screens/TutorialScreen.tsx';
import { WelcomeScreen } from '../screens/WelcomeScreen.tsx';
import { useTheme } from '../theme/useTheme.ts';
import { GalleryScreen } from '../ui/gallery.tsx';
import { SystemHeader } from '../ui/SystemHeader.tsx';
import { SCREEN_BODY_TEST_ID, SCREEN_TEST_ID } from '../ui/webShellLayout.ts';
import { withBaseUrl } from './baseUrl.ts';
import { devScreens, initialParams, linking, resolveLinkPath, type ParamList } from './linking.ts';
import { initialRoute, routes, type RouteName } from './routes.ts';

const Stack = createNativeStackNavigator<ParamList>();
type ScreenComponent = ComponentType<NativeStackScreenProps<ParamList, RouteName>>;
const screens: Partial<Record<RouteName, ScreenComponent>> = { Welcome: WelcomeScreen, CameraPriming: CameraPrimingScreen as ScreenComponent, Tutorial: TutorialScreen as ScreenComponent, Lens: LensScreen as ScreenComponent, Home: HomeScreen, RiftWindow: RiftWindowScreen, RankUp: RankUpScreen, Household: HouseholdScreen, RotaWeek: RotaWeekScreen as ScreenComponent, Invite: InviteScreen, SpotCheck: SpotCheckScreen, ProofCapture: ProofCaptureScreen as ScreenComponent, QuestLibrary: QuestLibraryScreen as ScreenComponent, QuestEditor: QuestEditorScreen as ScreenComponent, Result: ResultScreen, Friends: FriendsScreen as ScreenComponent, ProfileSetup: ProfileSetupScreen as ScreenComponent, Status: StatusScreen, RankTrial: RankTrialScreen, Settings: SettingsScreen, Privacy: PrivacyRoute, KeeperSettings: KeeperSettingsScreen as ScreenComponent, Ledger: LedgerScreen as ScreenComponent, Inbox: InboxScreen, NotificationSettings: NotificationSettingsScreen, Paywall: PaywallScreen, SignIn: AuthScreen, AccountClaim: AuthScreen, LinkedServices: LinkedServicesScreen as ScreenComponent, ReportProblem: ReportProblemScreen, EchoGallery: EchoGalleryScreen as ScreenComponent };
const extra = (Constants.expoConfig?.extra ?? {}) as { baseUrl?: string };
const linkState = (path: string, opts?: Parameters<typeof getStateFromPath>[1]) => resolveLinkPath(path) ?? getStateFromPath(path, opts);
const navLinking = withBaseUrl({ ...linking, getStateFromPath: linkState }, extra.baseUrl || Constants.expoConfig?.experiments?.baseUrl, { getStateFromPath: linkState, getPathFromState });

export function RootNavigator() {
  const { scheme, color } = useTheme();
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const theme = { ...base, colors: { ...base.colors, background: color.ground, card: color.surface, text: color.text, border: color.border } };
  return (
    <NavigationContainer theme={theme} linking={navLinking}>
      <Stack.Navigator
        initialRouteName={initialRoute}
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.ground } }}
        screenLayout={({ children, route, navigation, options }) => (
          <View testID={SCREEN_TEST_ID} style={[styles.screen, { backgroundColor: color.ground }]}>
            <SystemHeader
              routeName={route.name}
              title={typeof options.title === 'string' ? options.title : undefined}
              canGoBack={navigation.canGoBack()}
              onBack={() => navigation.goBack()}
            />
            <View testID={SCREEN_BODY_TEST_ID} style={styles.body}>{children}</View>
          </View>
        )}
      >
        {routes.map((r) => (
          <Stack.Screen key={r.name} name={r.name} component={screens[r.name] ?? StubScreen} options={{ title: r.title }}
            initialParams={r.name === initialRoute ? initialParams : undefined} />
        ))}
        {devScreens.map((r) => <Stack.Screen key={r.name} name={r.name} component={GalleryScreen} options={{ title: r.title }} />)}
      </Stack.Navigator>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { flex: 1 },
});
