import { t } from '../i18n/index.ts';
import type { StateCopy } from '../states/screenState.ts';

// S1–S11 from docs/prd/screens.md: one primary action each, and the copy for its designed
// states. `error` is a failed load and its action always retries; outcomes such as a
// rejected proof (with Appeal) are ready content, never an error state.
// The Keeper's voice is blunt, short and second person (E7.R1); final lines come
// from the style guide.

export type RouteName =
  | 'Welcome' | 'CameraPriming' | 'Lens' | 'RiftWindow' | 'ActiveRift' | 'ProofCapture'
  | 'Judging' | 'Result' | 'RankUp' | 'Home' | 'Status' | 'RankTrial' | 'Tutorial'
  | 'Household' | 'RotaWeek' | 'Invite' | 'SpotCheck' | 'EchoGallery' | 'Friends' | 'ProfileSetup' | 'Settings' | 'Privacy' | 'KeeperSettings' | 'Ledger' | 'Inbox' | 'NotificationSettings' | 'Paywall' | 'SignIn' | 'AccountClaim' | 'LinkedServices' | 'ReportProblem' | 'QuestLibrary' | 'QuestEditor';

export type Route = {
  id: `S${number}`;
  name: RouteName;
  title: string;
  primary?: { label: string; next?: Exclude<RouteName, 'Paywall' | 'EchoGallery'> };
  copy: Partial<StateCopy>;
};

const defaults: StateCopy = {
  loading: t('state.loading'),
  error: { title: t('route.default.errorTitle'), body: t('route.default.errorBody'), action: t('state.retry') },
  offline: { title: t('route.default.offlineTitle'), body: t('route.default.offlineBody') },
};

export const routes: readonly Route[] = [
  { id: 'S1', name: 'Welcome', title: t('route.Welcome.title'), primary: { label: t('route.Welcome.primary'), next: 'CameraPriming' },
    copy: { offline: { title: t('route.default.offlineTitle'), body: t('route.Welcome.offlineBody') } } },
  { id: 'S1', name: 'Tutorial', title: t('route.Tutorial.title'), primary: { label: t('route.Tutorial.primary'), next: 'Home' },
    copy: { loading: t('route.Tutorial.loading'), error: { title: t('route.Tutorial.errorTitle'), body: t('route.default.errorBody') },
      offline: { title: t('route.Tutorial.offlineTitle'), body: t('route.Tutorial.offlineBody') } } },
  { id: 'S2', name: 'CameraPriming', title: t('route.CameraPriming.title'), primary: { label: t('route.CameraPriming.primary'), next: 'Lens' },
    copy: { error: { title: t('route.CameraPriming.errorTitle'), body: t('route.CameraPriming.errorBody') } } },
  { id: 'S3', name: 'Lens', title: t('route.Lens.title'), primary: { label: t('route.Lens.primary'), next: 'RiftWindow' },
    copy: { empty: { title: t('route.Lens.emptyTitle'), body: t('route.Lens.emptyBody') }, loading: t('route.Lens.loading'),
      error: { title: t('route.Lens.errorTitle'), body: t('route.Lens.errorBody'), action: t('route.Lens.errorAction') } } },
  { id: 'S4', name: 'RiftWindow', title: t('route.RiftWindow.title'), primary: { label: t('route.RiftWindow.primary'), next: 'ActiveRift' },
    copy: { error: { title: t('route.RiftWindow.errorTitle'), body: t('route.RiftWindow.errorBody') } } },
  { id: 'S5', name: 'ActiveRift', title: t('route.ActiveRift.title'), primary: { label: t('route.ActiveRift.primary'), next: 'ProofCapture' },
    copy: { loading: t('route.ActiveRift.loading'), offline: { title: t('route.ActiveRift.offlineTitle'), body: t('route.ActiveRift.offlineBody') } } },
  { id: 'S6', name: 'ProofCapture', title: t('route.ProofCapture.title'), primary: { label: t('route.ProofCapture.primary'), next: 'Judging' },
    copy: { loading: t('route.ProofCapture.loading'), offline: { title: t('route.ProofCapture.offlineTitle'), body: t('route.ProofCapture.offlineBody') } } },
  { id: 'S7', name: 'Judging', title: t('route.Judging.title'), primary: { label: t('route.Judging.primary'), next: 'Result' },
    copy: { loading: t('route.Judging.loading'),
      error: { title: t('route.Judging.errorTitle'), body: t('route.Judging.errorBody') } } },
  { id: 'S8', name: 'Result', title: t('route.Result.title'), primary: { label: t('route.Result.primary'), next: 'RankUp' },
    copy: { error: { title: t('route.Result.errorTitle'), body: t('route.Result.errorBody') } } },
  { id: 'S9', name: 'RankUp', title: t('route.RankUp.title'), primary: { label: t('route.RankUp.primary'), next: 'Home' }, copy: {} },
  { id: 'S10', name: 'Home', title: t('route.Home.title'), primary: { label: t('route.Home.primary'), next: 'RiftWindow' },
    copy: { empty: { title: t('route.Home.emptyTitle'), body: t('route.Home.emptyBody') }, loading: t('route.Home.loading'),
      offline: { title: t('route.default.offlineTitle'), body: t('route.Home.offlineBody') } } },
  { id: 'S11', name: 'Status', title: t('route.Status.title'), primary: { label: t('route.Status.primary'), next: 'RankTrial' },
    copy: { empty: { title: t('route.Status.emptyTitle'), body: t('route.Status.emptyBody') },
      loading: t('route.Status.loading'), offline: { title: t('route.default.offlineTitle'), body: t('route.Status.offlineBody') } } },
  { id: 'S12', name: 'RankTrial', title: t('route.RankTrial.title'), primary: { label: t('route.RankTrial.primary'), next: 'Home' },
    copy: { empty: { title: t('route.RankTrial.emptyTitle'), body: t('route.RankTrial.emptyBody') }, loading: t('route.RankTrial.loading'),
      error: { title: t('route.RankTrial.errorTitle'), body: t('route.RankTrial.errorBody') },
      offline: { title: t('route.RankTrial.offlineTitle'), body: t('route.RankTrial.offlineBody') } } },
  { id: 'S13', name: 'Household', title: t('route.Household.title'), primary: { label: t('route.Household.primary'), next: 'RotaWeek' },
    copy: { empty: { title: t('route.Household.emptyTitle'), body: t('route.Household.emptyBody') }, loading: t('route.Household.loading'),
      offline: { title: t('route.default.offlineTitle'), body: t('route.Household.offlineBody') } } },
  { id: 'S14', name: 'RotaWeek', title: t('route.RotaWeek.title'), primary: { label: t('route.RotaWeek.primary'), next: 'SpotCheck' },
    copy: { empty: { title: t('route.RotaWeek.emptyTitle'), body: t('route.RotaWeek.emptyBody') }, loading: t('route.RotaWeek.loading') } },
  { id: 'S15', name: 'Invite', title: t('route.Invite.title'), primary: { label: t('route.Invite.primary'), next: 'Household' },
    copy: { empty: { title: t('route.Invite.emptyTitle'), body: t('route.Invite.emptyBody') }, loading: t('route.Invite.loading') } },
  { id: 'S16', name: 'SpotCheck', title: t('route.SpotCheck.title'), primary: { label: t('route.SpotCheck.primary'), next: 'Household' },
    copy: { empty: { title: t('route.SpotCheck.emptyTitle'), body: t('route.SpotCheck.emptyBody') }, loading: t('route.SpotCheck.loading') } },
  { id: 'S18', name: 'Ledger', title: t('route.Ledger.title'), primary: { label: t('route.Ledger.primary') },
    copy: { empty: { title: t('route.Ledger.emptyTitle'), body: t('route.Ledger.emptyBody') }, loading: t('route.Ledger.loading'),
      error: { title: t('route.Ledger.pendingTitle'), body: t('route.Ledger.errorBody'), action: t('route.Privacy.errorAction') },
      offline: { title: t('route.Ledger.pendingTitle'), body: t('route.Ledger.offlineBody') } } },
  { id: 'S19', name: 'EchoGallery', title: 'Echo gallery', primary: { label: 'Open an Echo' },
    copy: { empty: { title: 'No Echoes earned yet', body: 'Clear Rifts to unlock Echoes. Each mark holds the real moments behind it.' },
      loading: 'Loading your Echoes', offline: { title: "You're offline", body: 'Your Echoes load when you are back online.' } } },
  { id: 'S20', name: 'Friends', title: t('route.Friends.title'), primary: { label: t('route.Friends.primary') },
    copy: { empty: { title: t('route.Friends.emptyTitle'), body: t('route.Friends.emptyBody') },
      loading: t('route.Friends.loading'), offline: { title: t('route.default.offlineTitle'), body: t('route.Friends.offlineBody') } } },
  { id: 'S21', name: 'Inbox', title: t('route.Inbox.title'), primary: { label: t('route.Inbox.primary'), next: 'Home' },
    copy: { empty: { title: t('route.Inbox.emptyTitle'), body: t('route.Inbox.emptyBody') }, loading: t('route.Inbox.loading'),
      offline: { title: t('route.default.offlineTitle'), body: t('route.Inbox.offlineBody') } } },
  { id: 'S23', name: 'NotificationSettings', title: t('route.NotificationSettings.title'), primary: { label: t('route.NotificationSettings.primary'), next: 'Inbox' },
    copy: { loading: t('route.NotificationSettings.loading') } },
  { id: 'S29', name: 'SignIn', title: t('route.SignIn.title'), primary: { label: t('route.SignIn.primary'), next: 'Home' },
    copy: { loading: t('route.SignIn.loading'), offline: { title: t('route.default.offlineTitle'), body: t('route.SignIn.offlineBody') } } },
  { id: 'S30', name: 'AccountClaim', title: t('route.AccountClaim.title'), primary: { label: t('route.AccountClaim.primary'), next: 'Home' },
    copy: { loading: t('route.AccountClaim.loading'), offline: { title: t('route.default.offlineTitle'), body: t('route.AccountClaim.offlineBody') } } },
  { id: 'S11', name: 'ProfileSetup', title: t('route.ProfileSetup.title'), primary: { label: t('route.ProfileSetup.primary'), next: 'Status' },
    copy: { empty: { title: t('route.ProfileSetup.emptyTitle'), body: t('route.ProfileSetup.emptyBody') },
      loading: t('route.ProfileSetup.loading'), offline: { title: t('route.default.offlineTitle'), body: t('route.ProfileSetup.offlineBody') } } },
  { id: 'S22', name: 'Settings', title: t('route.Settings.title'), primary: { label: t('route.Settings.primary') }, copy: {} },
  { id: 'S24', name: 'Privacy', title: t('route.Privacy.title'), primary: { label: t('route.Privacy.primary') },
    copy: { loading: t('route.Privacy.loading'), error: { title: t('route.Privacy.errorTitle'), body: t('route.Privacy.errorBody'), action: t('route.Privacy.errorAction') },
      offline: { title: t('route.default.offlineTitle'), body: t('route.Privacy.offlineBody') } } },
  { id: 'S23', name: 'KeeperSettings', title: t('route.KeeperSettings.title'), primary: { label: t('route.KeeperSettings.primary') },
    copy: { loading: t('route.KeeperSettings.loading'), offline: { title: t('route.default.offlineTitle'), body: t('route.KeeperSettings.offlineBody') } } },
  { id: 'S25', name: 'Paywall', title: 'RIFT Plus', primary: { label: 'Start trial' },
    copy: { loading: 'Price loading',
      error: { title: 'Store unavailable', body: 'Try again later. Free play keeps working.', action: 'Try again' },
      offline: { title: "You're offline", body: 'Store prices load when you are back online. Free play keeps working.' } } },
  { id: 'S26', name: 'QuestLibrary', title: t('route.QuestLibrary.title'), primary: { label: t('route.QuestLibrary.primary'), next: 'Home' },
    copy: { loading: t('route.QuestLibrary.loading'), offline: { title: t('route.default.offlineTitle'), body: t('route.QuestLibrary.offlineBody') } } },
  { id: 'S27', name: 'QuestEditor', title: t('route.QuestEditor.title'), primary: { label: t('route.QuestEditor.primary'), next: 'Home' },
    copy: { loading: t('route.QuestEditor.loading'), offline: { title: t('route.default.offlineTitle'), body: t('route.QuestEditor.offlineBody') } } },
  { id: 'S28', name: 'LinkedServices', title: t('route.LinkedServices.title'), primary: { label: t('route.LinkedServices.primary') },
    copy: { empty: { title: t('route.LinkedServices.emptyTitle'), body: t('route.LinkedServices.emptyBody') }, loading: t('route.LinkedServices.loading'),
      error: { title: t('route.LinkedServices.errorTitle'), body: t('route.LinkedServices.errorBody'), action: t('common.retry') },
      offline: { title: t('route.default.offlineTitle'), body: t('route.LinkedServices.offlineBody') } } },
  { id: 'S22', name: 'ReportProblem', title: t('route.ReportProblem.title'), primary: { label: t('route.ReportProblem.primary') },
    copy: { empty: { title: t('route.ReportProblem.emptyTitle'), body: t('route.ReportProblem.emptyBody') },
      loading: t('route.ReportProblem.loading'), error: { title: t('route.ReportProblem.errorTitle'), body: t('route.default.errorBody') },
      offline: { title: t('route.default.offlineTitle'), body: t('route.ReportProblem.offlineBody') } } },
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
export const devRoutes: readonly { name: DevRouteName; title: string }[] = [{ name: 'Gallery', title: t('route.Gallery.title') }];
