import { useCallback, useEffect, useState } from 'react';

import type { Params } from '../navigation/linking.ts';
import type { RouteName } from '../navigation/routes.ts';
import { boardStorage, lens, provider } from '../providers/index.ts';
import type { ScreenState } from '../states/screenState.ts';
import { loadScreen, previewState, type Loaded } from './load.ts';
import { loadKeyValues, screenArgs } from './screenArgs.ts';

export function useScreen(name: RouteName, paramsOrPreview?: Params | string, paramsOrRiftId?: Params | string) {
  const { params, preview } = screenArgs(paramsOrPreview, paramsOrRiftId);
  const [state, setState] = useState<ScreenState<Loaded>>({ kind: 'loading' });
  const load = useCallback(() => {
    let live = true;
    const forced = previewState(preview);
    if (forced) return setState(forced);
    setState({ kind: 'loading' });
    loadScreen(name, provider, lens, params, boardStorage).then((s) => live && setState(s));
    return () => { live = false; };
  // A new params object with the same LOAD_KEYS values must not reload the screen.
  }, [name, preview, ...loadKeyValues(params)]);
  useEffect(load, [load]);
  return { state, retry: load };
}
