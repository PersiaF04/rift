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
  status: 'Nothing here yet' | 'Loading' | 'Something went wrong' | 'Offline';
  title: string;
  body?: string;
  action?: string;
  progress?: number;
};

const percent = (p: number) => Math.round(Math.min(1, Math.max(0, p)) * 100);

export function describeState<T>(state: Exclude<ScreenState<T>, { kind: 'ready' }>, copy: StateCopy): StateView {
  switch (state.kind) {
    case 'empty':
      return copy.empty
        ? { status: 'Nothing here yet', ...copy.empty }
        : { status: 'Nothing here yet', title: 'Nothing here yet' };
    case 'loading':
      return state.progress === undefined
        ? { status: 'Loading', title: copy.loading }
        : { status: 'Loading', title: `${copy.loading} ${percent(state.progress)}%`, progress: percent(state.progress) };
    case 'error':
      return {
        status: 'Something went wrong',
        title: copy.error.title,
        body: copy.error.body,
        action: state.retryable ? copy.error.action ?? 'Try again' : undefined,
      };
    case 'offline':
      return { status: 'Offline', ...copy.offline };
  }
}
