import { StackActions, type NavigationAction } from '@react-navigation/native';

import type { Params } from './linking.ts';
import type { RouteName } from './routes.ts';

export const pushRoute = (nav: { dispatch: (action: NavigationAction) => void }, name: RouteName, params?: Params) =>
  nav.dispatch(StackActions.push(name, params));
