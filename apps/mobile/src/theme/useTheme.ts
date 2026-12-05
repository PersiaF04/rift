import { useColorScheme } from 'react-native';

import { colors, type Scheme } from './tokens.ts';

export function useTheme() {
  const scheme: Scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  return { scheme, color: colors[scheme] };
}
