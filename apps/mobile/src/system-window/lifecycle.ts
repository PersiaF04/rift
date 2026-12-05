import type { WindowPhase } from './motion.ts';

export type WindowState = 'hidden' | WindowPhase;
export type WindowEvent = 'show' | 'hide' | 'settled';

// show → enter → (settled) idle → hide → dismiss → (settled) hidden.
// Showing during a dismiss re-enters; hiding during an enter dismisses from where it is.
export function nextWindowState(state: WindowState, event: WindowEvent): WindowState {
  switch (event) {
    case 'show':
      return state === 'hidden' || state === 'dismiss' ? 'enter' : state;
    case 'hide':
      return state === 'enter' || state === 'idle' ? 'dismiss' : state;
    case 'settled':
      if (state === 'enter') return 'idle';
      if (state === 'dismiss') return 'hidden';
      return state;
  }
}
