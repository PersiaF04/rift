import { NavigationContainer, DarkTheme, DefaultTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { StubScreen } from '../screens/StubScreen.tsx';
import { useTheme } from '../theme/useTheme.ts';
import { linking, type ParamList } from './linking.ts';
import { initialRoute, routes } from './routes.ts';

const Stack = createNativeStackNavigator<ParamList>();

export function RootNavigator() {
  const { scheme, color } = useTheme();
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const theme = { ...base, colors: { ...base.colors, background: color.ground, card: color.surface, text: color.text, border: color.border } };
  return (
    <NavigationContainer theme={theme} linking={linking}>
      <Stack.Navigator initialRouteName={initialRoute}>
        {routes.map((r) => (
          <Stack.Screen key={r.name} name={r.name} component={StubScreen} options={{ title: r.title }}
            initialParams={r.name === initialRoute ? { page: 1 } : undefined} />
        ))}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
