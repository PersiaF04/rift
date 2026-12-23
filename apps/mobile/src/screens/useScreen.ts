import { useCallback, useEffect, useState } from 'react';

import type { Params } from '../navigation/linking.ts';
import type { RouteName } from '../navigation/routes.ts';
import { boardStorage, lens, provider } from '../providers/index.ts';
import type { ScreenState } from '../states/screenState.ts';
import { loadScreen, previewState, type Loaded } from './load.ts';

export function useScreen(name: RouteName, paramsOrPreview?: Params | string, paramsOrRiftId?: Params | string) {
  const extra: Params = typeof paramsOrRiftId === 'string' ? { riftId: paramsOrRiftId } : paramsOrRiftId;
  const params: Params = typeof paramsOrPreview === 'string'
    ? { ...extra, state: paramsOrPreview }
    : paramsOrPreview ?? extra;
  const preview = typeof paramsOrPreview === 'string' ? paramsOrPreview : params?.state;
  const [state, setState] = useState<ScreenState<Loaded>>({ kind: 'loading' });
  const load = useCallback(() => {
    let live = true;
    const forced = previewState(preview);
    if (forced) return setState(forced);
    setState({ kind: 'loading' });
    loadScreen(name, provider, lens, params, boardStorage).then((s) => live && setState(s));
    return () => { live = false; };
  }, [name, preview, params?.noCamera, params?.riftId, params?.proofId, params?.appealId, params?.ledgerId, params?.householdId, params?.duelId, params?.day, params?.rank, params?.code]);
  useEffect(load, [load]);
  return { state, retry: load };
}
