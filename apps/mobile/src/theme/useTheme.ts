import { createContext, useContext } from 'react';

import { colors, type Scheme } from './tokens.ts';

// The gallery previews a scheme and a larger text scale without changing OS settings.
type Override = { scheme?: Scheme; textScale?: number };
const OverrideContext = createContext<Override>({});
export const ThemeOverride = OverrideContext.Provider;

export function useTheme() {
  const override = useContext(OverrideContext);
  // Manhwa System defaults to the dark field; ThemeOverride can preview light.
  const scheme: Scheme = override.scheme ?? 'dark';
  return { scheme, color: colors[scheme], textScale: override.textScale ?? 1 };
}
