import { formatPercent, t } from '../i18n/index.ts';

// Every screen renders one of these. Only `ready` shows real content; the others are
// designed states with words (screens.md: never raw JSON or a spinner on its own).
export type ScreenState<T> =
  | { kind: 'ready'; data: T }
  | { kind: 'empty' }
  | { kind: 'loading'; progress?: number }
  | { kind: 'error'; retryable: boolean }
  | { kind: 'offline'; cached?: T };

export type StateCopy = {
  empty?: { title: string; body: string; action?: string };
  loading: string;
  error: { title: string; body: string; action?: string };
  offline: { title: string; body: string };
};

export type StateView = {
  status: string;
  title: string;
  body?: string;
  action?: string;
  progress?: number;
};

// Error and offline interrupt the player, so screen readers hear them as alerts.
export const statusRole = (kind: Exclude<ScreenState<unknown>, { kind: 'ready' }>['kind']) =>
  kind === 'error' || kind === 'offline' ? ('alert' as const) : ('text' as const);

const percent = (p: number) => Math.round(Math.min(1, Math.max(0, p)) * 100);

export function describeState<T>(state: Exclude<ScreenState<T>, { kind: 'ready' }>, copy: StateCopy): StateView {
  switch (state.kind) {
    case 'empty':
      return copy.empty
        ? { status: t('state.empty'), ...copy.empty }
        : { status: t('state.empty'), title: t('state.empty') };
    case 'loading':
      return state.progress === undefined
        ? { status: t('state.loading'), title: copy.loading }
        : {
          status: t('state.loading'),
          title: t('state.loadingProgress', { label: copy.loading, percent: formatPercent(state.progress) }),
          progress: percent(state.progress),
        };
    case 'error':
      return {
        status: t('state.error'),
        title: copy.error.title,
        body: copy.error.body,
        action: state.retryable ? copy.error.action ?? t('state.retry') : undefined,
      };
    case 'offline':
      return { status: t('state.offline'), ...copy.offline };
  }
}
