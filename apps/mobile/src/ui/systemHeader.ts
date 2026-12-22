import { devRoutes, routes } from '../navigation/routes.ts';
import { space } from '../theme/tokens.ts';

export type HeaderSpec = {
  title: string;
  showBack: boolean;
  paddingTop: number;
  paddingLeft: number;
  paddingRight: number;
};

const fallbackTitle = new Map<string, string>([
  ...routes.map((r) => [r.name, r.title] as const),
  ...devRoutes.map((r) => [r.name, r.title] as const),
]);

const clampInset = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);

// Pure layout/content spec for the in-world SystemHeader bar.
export function headerSpec(input: {
  routeName: string;
  title?: string;
  canGoBack: boolean;
  insets: { top: number; left: number; right: number };
}): HeaderSpec {
  const title = input.title?.trim() || fallbackTitle.get(input.routeName) || input.routeName;
  return {
    title,
    showBack: Boolean(input.canGoBack),
    paddingTop: Math.max(clampInset(input.insets.top), space[2]),
    paddingLeft: space[4] + clampInset(input.insets.left),
    paddingRight: space[4] + clampInset(input.insets.right),
  };
}
