import { NavigationContainer, DarkTheme, DefaultTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { ComponentType } from 'react';

import { CustomQuestScreen } from '../screens/CustomQuestScreen.tsx';
import { FriendsScreen } from '../screens/FriendsScreen.tsx';
import { HomeScreen } from '../screens/HomeScreen.tsx';
import { HouseholdScreen } from '../screens/HouseholdScreen.tsx';
import { ProofCaptureScreen } from '../screens/ProofCaptureScreen.tsx';
import { QuestLibraryScreen } from '../screens/QuestLibraryScreen.tsx';
import { ResultScreen } from '../screens/ResultScreen.tsx';
import { StubScreen } from '../screens/StubScreen.tsx';
import { TutorialScreen } from '../screens/TutorialScreen.tsx';
import { WelcomeScreen } from '../screens/WelcomeScreen.tsx';
import { useTheme } from '../theme/useTheme.ts';
import { GalleryScreen } from '../ui/gallery.tsx';
import { devScreens, initialParams, linking, type ParamList } from './linking.ts';
import { initialRoute, routes, type RouteName } from './routes.ts';

const Stack = createNativeStackNavigator<ParamList>();
const screens: Partial<Record<RouteName, ComponentType<any>>> = { Welcome: WelcomeScreen, CameraPriming: WelcomeScreen, Tutorial: TutorialScreen, Home: HomeScreen, Household: HouseholdScreen, ProofCapture: ProofCaptureScreen, QuestLibrary: QuestLibraryScreen, CustomQuest: CustomQuestScreen, Result: ResultScreen, Friends: FriendsScreen };

export function RootNavigator() {
  const { scheme, color } = useTheme();
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const theme = { ...base, colors: { ...base.colors, background: color.ground, card: color.surface, text: color.text, border: color.border } };
  return (
    <NavigationContainer theme={theme} linking={linking}>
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
