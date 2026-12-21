import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { RootNavigator } from './src/navigation/RootNavigator.tsx';
import { preloadSfx } from './src/sound/useSfx.ts';
import { WebShell } from './src/ui/WebShell.tsx';

const WEB_FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@600;700&family=IBM+Plex+Sans:wght@400;600;700&display=swap';

export default function App() {
  useEffect(() => { preloadSfx(); }, []);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    if (document.getElementById('rift-fonts')) return;
    const link = document.createElement('link');
    link.id = 'rift-fonts';
    link.rel = 'stylesheet';
    link.href = WEB_FONTS_HREF;
    document.head.appendChild(link);
  }, []);
  return (
    <SafeAreaProvider>
      <WebShell>
        <RootNavigator />
      </WebShell>
      <StatusBar style="light" />
    </SafeAreaProvider>
  );
}
