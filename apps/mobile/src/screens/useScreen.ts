import { useCallback, useEffect, useState } from 'react';

import type { RouteName } from '../navigation/routes.ts';
import { lens, provider } from '../providers/index.ts';
import type { ScreenState } from '../states/screenState.ts';
import { loadScreen, previewState, type Loaded } from './load.ts';

export function useScreen(name: RouteName, preview?: string, riftId?: string) {
  const [state, setState] = useState<ScreenState<Loaded>>({ kind: 'loading' });
  const load = useCallback(() => {
    let live = true;
    const forced = previewState(preview);
    if (forced) return setState(forced);
    setState({ kind: 'loading' });
    loadScreen(name, provider, lens, riftId).then((s) => live && setState(s));
    return () => { live = false; };
  }, [name, preview, riftId]);
  useEffect(load, [load]);
  return { state, retry: load };
}
