import type { StateCopy } from '../states/screenState.ts';

// S1–S11 from docs/prd/screens.md: one primary action each, and the copy for its designed
// states. `error` is a failed load and its action always retries; outcomes such as a
// rejected proof (with Appeal) are ready content, never an error state.
// The Keeper's voice is blunt, short and second person (E7.R1); final lines come
// from the style guide.

export type RouteName =
  | 'Welcome' | 'CameraPriming' | 'Lens' | 'RiftWindow' | 'ActiveRift' | 'ProofCapture'
  | 'Judging' | 'Result' | 'RankUp' | 'Home' | 'Status' | 'RankTrial' | 'Tutorial'
  | 'Household' | 'RotaWeek' | 'Invite' | 'SpotCheck' | 'Friends' | 'ProfileSetup' | 'Settings' | 'Privacy' | 'KeeperSettings' | 'Ledger' | 'SignIn' | 'AccountClaim';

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
    copy: { loading: 'The Keeper is checking',
      error: { title: 'Pending verification', body: 'Your proof is safe. It is never rejected because a check is down.' } } },
  { id: 'S8', name: 'Result', title: 'Proof sealed', primary: { label: 'Continue', next: 'RankUp' },
    copy: { error: { title: "The verdict didn't load", body: 'Your proof is safe and stays pending verification.' } } },
  { id: 'S9', name: 'RankUp', title: 'Rank up', primary: { label: 'Continue', next: 'Home' }, copy: {} },
  { id: 'S10', name: 'Home', title: 'Quest board', primary: { label: 'Open the top Rift', next: 'RiftWindow' },
    copy: { empty: { title: 'Sample Rifts for today', body: 'Clear one to see how proof and XP work.' }, loading: "Loading today's Rifts",
      offline: { title: "You're offline", body: 'Showing the board saved on this phone.' } } },
  { id: 'S11', name: 'Status', title: 'Status', primary: { label: 'Start Rank Trial', next: 'RankTrial' },
    copy: { empty: { title: 'New player', body: 'Discipline, Focus, Order, Knowledge and Vitality grow from the Rifts you clear.' },
      loading: 'Loading your status', offline: { title: "You're offline", body: 'Showing your last saved status.' } } },
  { id: 'S12', name: 'RankTrial', title: 'Rank Trial', primary: { label: 'Begin trial', next: 'Home' },
    copy: { empty: { title: 'No trial yet', body: 'Earn more XP to unlock your next Rank Trial.' }, loading: 'Loading your Rank Trial',
      error: { title: "The trial didn't load", body: 'Your progress is saved. Resume later or try again.' },
      offline: { title: 'Resume later', body: 'Your trial progress is saved. Pick up where you left off when you are back online.' } } },
  { id: 'S13', name: 'Household', title: 'Your house', primary: { label: 'Claim my turn', next: 'RotaWeek' },
    copy: { empty: { title: 'Invite your house', body: 'Share your link or QR code. The rota starts when someone joins.' }, loading: 'Loading your house',
      offline: { title: "You're offline", body: 'Your house and rota load when you are back online.' } } },
  { id: 'S14', name: 'RotaWeek', title: 'This week', primary: { label: 'Swap or claim', next: 'SpotCheck' },
    copy: { empty: { title: 'No rota yet', body: 'Create one: add your housemates and the week fills itself.' }, loading: 'Loading the rota' } },
  { id: 'S15', name: 'Invite', title: 'Join the house', primary: { label: 'Join house', next: 'Household' },
    copy: { empty: { title: 'No invite yet', body: 'Ask a housemate to send you their link.' }, loading: 'Checking the invite' } },
  { id: 'S16', name: 'SpotCheck', title: 'Spot-check', primary: { label: 'Confirm', next: 'Household' },
    copy: { empty: { title: 'Nothing to check', body: 'When a housemate clears a Rift, it shows here for you to confirm.' }, loading: 'Loading spot-checks' } },
  { id: 'S18', name: 'Ledger', title: 'Weekly Ledger', primary: { label: 'Share' },
    copy: { empty: { title: 'Your first Ledger arrives Sunday', body: 'Preview: cleared Rifts, house wins and rank moments become panels as you play.' },
      loading: 'Revealing panels',
      error: { title: 'Generation pending', body: 'Your weekly Ledger is still being assembled. Try again shortly.', action: 'Try again' },
      offline: { title: 'Generation pending', body: 'Your Ledger loads when you are back online.' } } },
  { id: 'S20', name: 'Friends', title: 'Friends', primary: { label: 'Challenge to a duel' },
    copy: { empty: { title: 'Invite friends', body: 'Share your handle or link. Household and friends boards appear once someone joins.' },
      loading: 'Loading friends and boards', offline: { title: "You're offline", body: 'Showing your saved friends and weekly board.' } } },
  { id: 'S11', name: 'ProfileSetup', title: 'Profile setup', primary: { label: 'Save profile', next: 'Status' },
    copy: { empty: { title: 'Set up your profile', body: 'Choose a handle, timezone and energy pattern to tune your Rifts.' },
      loading: 'Loading your profile', offline: { title: "You're offline", body: 'Profile changes save when you are back online.' } } },
  { id: 'S22', name: 'Settings', title: 'Settings', primary: { label: 'System sounds' }, copy: {} },
  { id: 'S24', name: 'Privacy', title: 'Privacy and data', primary: { label: 'Export my data' },
    copy: { loading: 'Loading what RIFT holds', error: { title: "Your data summary didn't load", body: 'Nothing was changed.', action: 'Try again' },
      offline: { title: "You're offline", body: 'Export and deletion need a connection. Nothing was changed.' } } },
  { id: 'S23', name: 'KeeperSettings', title: 'Keeper settings', primary: { label: 'Save' },
    copy: { loading: 'Loading Keeper settings',
      offline: { title: "You're offline", body: 'Changes stay on this phone and sync when you are back.' } } },
  { id: 'S29', name: 'SignIn', title: 'Sign in', primary: { label: 'Continue with a passkey', next: 'Home' },
    copy: { loading: 'Waiting for sign-in', offline: { title: "You're offline", body: 'Sign in when you are back online. Your progress stays on this phone.' } } },
  { id: 'S30', name: 'AccountClaim', title: 'Keep your progress', primary: { label: 'Save with a passkey', next: 'Home' },
    copy: { loading: 'Saving your account', offline: { title: "You're offline", body: 'Your progress is safe on this phone. Save your account when you are back online.' } } },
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

// Developer screens: linked and registered only in dev builds, never part of the player flow.
export type DevRouteName = 'Gallery';
export const devRoutes: readonly { name: DevRouteName; title: string }[] = [{ name: 'Gallery', title: 'Component gallery' }];
