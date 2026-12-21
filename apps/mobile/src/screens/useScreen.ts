import { useCallback, useEffect, useState } from 'react';

import type { RouteName } from '../navigation/routes.ts';
import { lens, provider } from '../providers/index.ts';
import type { ScreenState } from '../states/screenState.ts';
import { loadScreen, previewState } from './load.ts';

export function useScreen(name: RouteName, preview?: string, proofId?: string) {
  const [state, setState] = useState<ScreenState<{ lines: string[] }>>({ kind: 'loading' });
  const load = useCallback(() => {
    let live = true;
    const forced = previewState(preview);
    if (forced) return setState(forced);
    setState({ kind: 'loading' });
    loadScreen(name, provider, lens, { proofId }).then((s) => live && setState(s));
    return () => { live = false; };
  }, [name, preview, proofId]);
  useEffect(load, [load]);
  return { state, retry: load };
}
