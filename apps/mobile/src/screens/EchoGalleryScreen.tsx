import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { useAnnounce } from '../a11y/useAnnounce.ts';
import type { Echo } from '../api/types.ts';
import { echoCard, echoDetail, gallerySummary } from '../echoes/gallery.ts';
import { t } from '../i18n/index.ts';
import type { ParamList } from '../navigation/linking.ts';
import { copyFor } from '../navigation/routes.ts';
import { provider } from '../providers/index.ts';
import { StateView } from '../states/StateView.tsx';
import type { ScreenState } from '../states/screenState.ts';
import { border, radius, space, touchTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Button } from '../ui/Button.tsx';
import { SystemPanel } from '../ui/SystemPanel.tsx';
import { Text } from '../ui/Text.tsx';
import { previewState } from './load.ts';

const detailAnnouncement = (open: ReturnType<typeof echoDetail> | null) =>
  open ? `${open.title}. ${open.status}. ${open.note ?? open.hint}` : undefined;

// S19: Echo gallery — locked silhouettes with hints; opening an Echo shows the real moments behind it.
export function EchoGalleryScreen({ route: nav }: NativeStackScreenProps<ParamList, 'EchoGallery'>) {
  const { color } = useTheme();
  const [state, setState] = useState<ScreenState<Echo[]>>({ kind: 'loading' });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [openedId, setOpenedId] = useState<string | null>(null);

  const load = useCallback(() => {
    let live = true;
    const forced = previewState(nav.params?.state);
    if (forced) return setState(forced as ScreenState<Echo[]>);
    setState({ kind: 'loading' });
    provider.getEchoes().then((res) => {
      if (!live) return;
      setState(!res.ok
        ? (res.error.kind === 'offline' ? { kind: 'offline' } : { kind: 'error', retryable: res.error.kind !== 'not_found' })
        : (res.value.length ? { kind: 'ready', data: res.value } : { kind: 'empty' }));
    });
    return () => { live = false; };
  }, [nav.params?.state]);
  useEffect(load, [load]);

  const list = state.kind === 'ready' ? state.data : [];
  const selected = list.find((e) => e.id === selectedId) ?? list[0];
  const detail = openedId ? list.find((e) => e.id === openedId) : undefined;
  const open = detail ? echoDetail(detail) : null;
  useAnnounce(detailAnnouncement(open));

  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={styles.content}>
      {state.kind !== 'ready' ? <StateView state={state} copy={copyFor('EchoGallery')} onAction={load} /> : (
        <>
          <SystemPanel kicker={t('echo.kicker')} title={gallerySummary(list).line}>
            {list.map((e) => <EchoCard key={e.id} echo={e} active={selected?.id === e.id} onPick={() => setSelectedId(e.id)} />)}
          </SystemPanel>
          {selected ? <Button label={t('echo.open')} hint={selected.name} onPress={() => setOpenedId(selected.id)} /> : null}
          {open ? (
            <SystemPanel kicker={t('echo.detailKicker')} title={open.title} accent>
              <View accessibilityLiveRegion="polite" style={styles.detail}>
                <Text variant="caption" muted>{open.status}</Text>
                <Text muted>{open.hint}</Text>
                {open.moments.map((m) => <Text key={m.id}>{m.line}</Text>)}
                {open.note ? <Text variant="caption" muted>{open.note}</Text> : null}
              </View>
            </SystemPanel>
          ) : null}
        </>
      )}
    </ScrollView>
  );
}

function EchoCard({ echo, active, onPick }: { echo: Echo; active: boolean; onPick: () => void }) {
  const { color } = useTheme();
  const c = echoCard(echo);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${c.title}, ${c.status}. ${c.subtitle}`}
      accessibilityState={{ selected: active }} onPress={onPick}
      style={[styles.card, { backgroundColor: c.locked ? color.surface : color.ground,
        borderColor: active ? color.focus : color.border, borderStyle: c.locked ? 'dashed' : 'solid',
        borderWidth: active ? border.thick : border.thin }]}>
      <Text variant="caption" muted={c.locked} style={c.locked ? undefined : { color: color.action }}>{c.status}</Text>
      <Text variant="label" muted={c.locked}>{c.title}</Text>
      <Text variant="caption" muted>{c.subtitle}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { gap: space[4], padding: space[4] },
  card: { minHeight: touchTarget, minWidth: touchTarget, padding: space[3], gap: space[1], borderRadius: radius.md },
  detail: { gap: space[2] },
});
