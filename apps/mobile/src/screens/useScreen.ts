import { useCallback, useEffect, useState } from 'react';

import type { Params } from '../navigation/linking.ts';
import type { RouteName } from '../navigation/routes.ts';
import { lens, provider } from '../providers/index.ts';
import type { ScreenState } from '../states/screenState.ts';
import { loadScreen, previewState, type Loaded } from './load.ts';

export function useScreen(name: RouteName, paramsOrPreview?: Params | string, riftIdArg?: string) {
  const params: Params = typeof paramsOrPreview === 'string' ? { state: paramsOrPreview, riftId: riftIdArg } : paramsOrPreview;
  const preview = params?.state;
  const noCamera = params?.noCamera;
  const riftId = params?.riftId ?? riftIdArg;
  const proofId = params?.proofId;
  const [state, setState] = useState<ScreenState<Loaded>>({ kind: 'loading' });
  const load = useCallback(() => {
    let live = true;
    const forced = previewState(preview);
    if (forced) return setState(forced);
    setState({ kind: 'loading' });
    loadScreen(name, provider, lens, { noCamera, riftId, proofId }).then((s) => live && setState(s));
    return () => { live = false; };
  }, [name, preview, noCamera, riftId, proofId]);
  useEffect(load, [load]);
  return { state, retry: load };
}
