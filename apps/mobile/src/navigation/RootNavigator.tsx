import { NavigationContainer, DarkTheme, DefaultTheme, getPathFromState, getStateFromPath } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import Constants from 'expo-constants';
import type { ComponentType } from 'react';

import { HouseholdScreen } from '../screens/HouseholdScreen.tsx';
import { ProofCaptureScreen } from '../screens/ProofCaptureScreen.tsx';
import { ResultScreen } from '../screens/ResultScreen.tsx';
import { StubScreen } from '../screens/StubScreen.tsx';
import { TutorialScreen } from '../screens/TutorialScreen.tsx';
import { WelcomeScreen } from '../screens/WelcomeScreen.tsx';
import { useTheme } from '../theme/useTheme.ts';
import { GalleryScreen } from '../ui/gallery.tsx';
import { withBaseUrl } from './baseUrl.ts';
import { devScreens, initialParams, linking, type ParamList } from './linking.ts';
import { initialRoute, routes, type RouteName } from './routes.ts';

const Stack = createNativeStackNavigator<ParamList>();
const screens: Partial<Record<RouteName, ComponentType<any>>> = { Welcome: WelcomeScreen, CameraPriming: WelcomeScreen, Tutorial: TutorialScreen, Household: HouseholdScreen, ProofCapture: ProofCaptureScreen, Result: ResultScreen };
const extra = (Constants.expoConfig?.extra ?? {}) as { baseUrl?: string };
const navLinking = withBaseUrl(linking, extra.baseUrl || Constants.expoConfig?.experiments?.baseUrl, { getStateFromPath, getPathFromState });

export function RootNavigator() {
  const { scheme, color } = useTheme();
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const theme = { ...base, colors: { ...base.colors, background: color.ground, card: color.surface, text: color.text, border: color.border } };
  return (
    <NavigationContainer theme={theme} linking={navLinking}>
      <Stack.Navigator initialRouteName={initialRoute}>
        {routes.map((r) => (
          <Stack.Screen key={r.name} name={r.name} component={screens[r.name] ?? StubScreen} options={{ title: r.title }}
            initialParams={r.name === initialRoute ? initialParams : undefined} />
        ))}
        {devScreens.map((r) => <Stack.Screen key={r.name} name={r.name} component={GalleryScreen} options={{ title: r.title }} />)}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
