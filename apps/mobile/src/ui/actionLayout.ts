import { space } from '../theme/tokens.ts';

// Fills the viewport so the footer can sink to thumb reach, and still scrolls when Dynamic Type grows the content.
// The bottom inset keeps the action clear of the home indicator.
export const actionContent = (bottomInset: number) =>
  ({ flexGrow: 1, gap: space[4], padding: space[4], paddingBottom: space[6] + bottomInset }) as const;

export const actionFooter = { marginTop: 'auto', gap: space[3] } as const;
