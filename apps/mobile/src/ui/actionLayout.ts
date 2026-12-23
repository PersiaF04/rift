import { space } from '../theme/tokens.ts';

// Fills the viewport so the footer sinks to thumb reach, clears the home indicator, and still scrolls with Dynamic Type.
export const actionContent = (bottomInset: number) =>
  ({ flexGrow: 1, gap: space[4], padding: space[4], paddingBottom: space[6] + bottomInset }) as const;

export const actionFooter = { marginTop: 'auto', gap: space[3] } as const;
