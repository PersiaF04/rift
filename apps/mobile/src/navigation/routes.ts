import type { StateCopy } from '../states/screenState.ts';

// S1–S11 from docs/prd/screens.md: one primary action each, and the copy for its designed
// states. `error` is a failed load and its action always retries; outcomes such as a
// rejected proof (with Appeal) are ready content, never an error state.
// The Keeper's voice is blunt, short and second person (E7.R1); final lines come
// from the style guide.

export type RouteName =
  | 'Welcome' | 'CameraPriming' | 'Lens' | 'RiftWindow' | 'ActiveRift' | 'ProofCapture'
  | 'Judging' | 'Result' | 'RankUp' | 'Home' | 'Status' | 'Tutorial';

export type Route = {
  id: `S${number}`;
  name: RouteName;
  title: string;
  primary?: { label: string; next?: RouteName };
  copy: Partial<StateCopy>;
};

const defaults: StateCopy = {
  loading: 'Loading',
  error: { title: "That didn't work", body: 'Nothing was lost.', action: 'Try again' },
  offline: { title: "You're offline", body: 'Your progress is kept on this phone and sends when you are back.' },
};

export const routes: readonly Route[] = [
  { id: 'S1', name: 'Welcome', title: 'Welcome', primary: { label: 'Start', next: 'CameraPriming' },
    copy: { offline: { title: "You're offline", body: 'Play the tutorial Rift here. XP lands once the server checks it.' } } },
  { id: 'S1', name: 'Tutorial', title: 'Tutorial Rift', primary: { label: 'Open the quest board', next: 'Home' },
    copy: { loading: 'Opening the tutorial Rift', error: { title: "The tutorial Rift didn't open", body: 'Nothing was lost.' },
      offline: { title: 'Playing on this phone', body: 'The tutorial runs offline. Nothing is awarded until the server checks a proof.' } } },
  { id: 'S2', name: 'CameraPriming', title: 'The Lens needs your camera', primary: { label: 'Allow camera', next: 'Lens' },
    copy: { error: { title: 'Camera is off', body: 'You can still play. Pick a Rift from the catalogue.' } } },
  { id: 'S3', name: 'Lens', title: 'The Lens', primary: { label: 'Open a Rift here', next: 'RiftWindow' },
    copy: { empty: { title: 'Point at a desk, sink or floor', body: 'Hold the phone steady for a moment.' }, loading: 'Scanning the room',
      error: { title: 'Redaction failed', body: 'Nothing was uploaded.', action: 'Retry' } } },
  { id: 'S4', name: 'RiftWindow', title: 'A Rift has opened', primary: { label: 'Accept', next: 'ActiveRift' },
    copy: { error: { title: "The Keeper can't read the room", body: 'Nothing was lost. Try again in a moment.' } } },
  { id: 'S5', name: 'ActiveRift', title: 'Rift in progress', primary: { label: 'Capture proof', next: 'ProofCapture' },
    copy: { loading: 'Rift timer running', offline: { title: 'Paused', body: 'The Rift paused while the app was away.' } } },
  { id: 'S6', name: 'ProofCapture', title: 'Before and after', primary: { label: 'Seal proof', next: 'Judging' },
    copy: { loading: 'Uploading proof', offline: { title: 'Upload queued', body: 'Your proof is saved and sends when you are back online.' } } },
  { id: 'S7', name: 'Judging', title: 'Judging', primary: { label: 'See the result', next: 'Result' },
    copy: { loading: 'The Keeper is checking, about 20 seconds',
      error: { title: 'Pending verification', body: 'Your proof is safe. It is never rejected because a check is down.' } } },
  { id: 'S8', name: 'Result', title: 'Proof sealed', primary: { label: 'Continue', next: 'RankUp' },
    copy: { error: { title: "The verdict didn't load", body: 'Your proof is safe and stays pending verification.' } } },
  { id: 'S9', name: 'RankUp', title: 'Rank up', primary: { label: 'Continue', next: 'Home' }, copy: {} },
  { id: 'S10', name: 'Home', title: 'Quest board', primary: { label: 'Open the top Rift', next: 'RiftWindow' },
    copy: { empty: { title: 'Sample Rifts for today', body: 'Clear one to see how proof and XP work.' }, loading: "Loading today's Rifts",
      offline: { title: "You're offline", body: 'Showing the board saved on this phone.' } } },
  { id: 'S11', name: 'Status', title: 'Status', primary: { label: 'Start Rank Trial' },
    copy: { empty: { title: 'New player', body: 'Discipline, Focus, Order, Knowledge and Vitality grow from the Rifts you clear.' },
      loading: 'Loading your status', offline: { title: "You're offline", body: 'Showing your last saved status.' } } },
];

export const initialRoute: RouteName = 'Welcome';

export function route(name: RouteName): Route {
  const found = routes.find((r) => r.name === name);
  if (!found) throw new Error(`No route ${name}`);
  return found;
}

export function copyFor(name: RouteName): StateCopy {
  const { copy } = route(name);
  return { ...defaults, ...copy };
}
