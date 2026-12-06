import type { ConfigContext, ExpoConfig } from 'expo/config';

// Build-time switches, read in the app through expo-constants (`extra`).
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  extra: {
    providers: process.env.RIFT_PROVIDERS ?? 'replay',
    replayScenario: process.env.RIFT_REPLAY_SCENARIO ?? 'normal',
  },
});
