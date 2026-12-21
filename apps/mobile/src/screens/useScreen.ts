import { useCallback, useEffect, useState } from 'react';

import type { Params } from '../navigation/linking.ts';
import type { RouteName } from '../navigation/routes.ts';
import { lens, provider } from '../providers/index.ts';
import type { ScreenState } from '../states/screenState.ts';
import { loadScreen, previewState } from './load.ts';

export function useScreen(name: RouteName, preview?: string, params?: Params) {
  const [state, setState] = useState<ScreenState<{ lines: string[] }>>({ kind: 'loading' });
  const load = useCallback(() => {
    let live = true;
    const forced = previewState(preview ?? params?.state);
    if (forced) return setState(forced);
    setState({ kind: 'loading' });
    loadScreen(name, provider, lens, params).then((s) => live && setState(s));
    return () => { live = false; };
  }, [name, preview, params]);
  useEffect(load, [load]);
  return { state, retry: load };
}
