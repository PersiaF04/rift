import type { ConfigContext, ExpoConfig } from 'expo/config';

// Build-time switches, read in the app through expo-constants (`extra`).
// EXPO_BASE_URL serves the web export from a subpath (the per-PR web preview).
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  experiments: { ...config.experiments, baseUrl: process.env.EXPO_BASE_URL },
  extra: {
    baseUrl: process.env.EXPO_BASE_URL ?? '',
    apiUrl: process.env.EXPO_PUBLIC_API_URL ?? '',
    providers: process.env.RIFT_PROVIDERS ?? 'http',
    replayScenario: process.env.RIFT_REPLAY_SCENARIO ?? 'normal',
    cameraPermission: process.env.RIFT_CAMERA_PERMISSION,
    ...(process.env.EAS_PROJECT_ID ? { eas: { projectId: process.env.EAS_PROJECT_ID } } : {}),
  },
});
