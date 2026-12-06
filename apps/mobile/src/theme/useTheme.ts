import { createContext, useContext } from 'react';
import { useColorScheme } from 'react-native';

import { colors, type Scheme } from './tokens.ts';

// The gallery previews a scheme and a larger text scale without changing OS settings.
type Override = { scheme?: Scheme; textScale?: number };
const OverrideContext = createContext<Override>({});
export const ThemeOverride = OverrideContext.Provider;

export function useTheme() {
  const override = useContext(OverrideContext);
  const os: Scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const scheme = override.scheme ?? os;
  return { scheme, color: colors[scheme], textScale: override.textScale ?? 1 };
}
