import { useCallback, useEffect, useState } from 'react';

import type { Params } from '../navigation/linking.ts';
import type { RouteName } from '../navigation/routes.ts';
import { lens, provider } from '../providers/index.ts';
import type { ScreenState } from '../states/screenState.ts';
import { loadScreen, previewState } from './load.ts';

export function useScreen(name: RouteName, preview?: string, params?: Params) {
  const [state, setState] = useState<ScreenState<{ lines: string[] }>>({ kind: 'loading' });
  const riftId = params?.riftId;
  const load = useCallback(() => {
    let live = true;
    const forced = previewState(preview);
    if (forced) return setState(forced);
    setState({ kind: 'loading' });
    loadScreen(name, provider, lens, riftId ? { riftId } : undefined).then((s) => live && setState(s));
    return () => { live = false; };
  }, [name, preview, riftId]);
  useEffect(load, [load]);
  return { state, retry: load };
}
