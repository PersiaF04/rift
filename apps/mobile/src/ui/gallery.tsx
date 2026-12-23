import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import type { Rank } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import { ProofSeal } from '../moments/ProofSeal.tsx';
import { RankUpCeremony } from '../moments/RankUpCeremony.tsx';
import { RiftOpening } from '../moments/RiftOpenAlert.tsx';
import { copyFor } from '../navigation/routes.ts';
import { RealityDiff } from '../reality-diff/RealityDiff.tsx';
import { StateView } from '../states/StateView.tsx';
import { SystemWindow } from '../system-window/SystemWindow.tsx';
import { colors, space, type Scheme } from '../theme/tokens.ts';
import { ThemeOverride, useTheme } from '../theme/useTheme.ts';
import { Button, GhostButton, PrimaryButton } from './Button.tsx';
import { ListRow } from './ListRow.tsx';
import { RankAvatar } from './RankAvatar.tsx';
import { RankBadge } from './RankBadge.tsx';
import { RankMark } from './RankMark.tsx';
import { Sheet } from './Sheet.tsx';
import { StatBar } from './StatBar.tsx';
import { StatRow } from './StatRow.tsx';
import { SwitchRow } from './SwitchRow.tsx';
import { SystemAlert } from './SystemAlert.tsx';
import { SystemPanel } from './SystemPanel.tsx';
import { Text } from './Text.tsx';
import { Toast } from './Toast.tsx';

const ranks: Rank[] = ['E', 'D', 'C', 'B', 'A', 'S'];
const none = () => {};
const states = [{ kind: 'empty' }, { kind: 'loading', progress: 0.4 }, { kind: 'error', retryable: true }, { kind: 'offline' }] as const;
const sheetStates = [{ kind: 'empty' }, { kind: 'loading', progress: 0.6 }, { kind: 'error', retryable: true }] as const;

// Dev-only (rift://gallery): every kit component in every state, for screenshots and review.
export function GalleryScreen() {
  const [scheme, setScheme] = useState<Scheme>(useTheme().scheme);
  const [large, setLarge] = useState(false);
  const [sheetIdx, setSheetIdx] = useState(0);
  const copy = copyFor('Home');
  return (
    <ThemeOverride value={{ scheme, textScale: large ? 1.5 : 1 }}>
      <ScrollView style={{ backgroundColor: colors[scheme].ground }} contentContainerStyle={styles.content}>
        <View style={styles.row}>
          <Button variant="secondary" label={t(scheme === 'dark' ? 'gallery.lightTheme' : 'gallery.darkTheme')} onPress={() => setScheme(scheme === 'dark' ? 'light' : 'dark')} />
          <Button variant="secondary" label={t(large ? 'gallery.defaultType' : 'gallery.largeType')} onPress={() => setLarge(!large)} />
        </View>
        <Section title={t('gallery.primitives')}>
          <SystemPanel kicker={t('gallery.systemKicker')} title={t('gallery.questPanel')} accent>
            <View style={styles.row}>{ranks.map((r) => <RankMark key={r} rank={r} size="sm" />)}</View>
            <StatRow name={t('stat.order')} value={14} max={20} /><StatRow name={t('stat.focus')} value={9} max={20} />
            <PrimaryButton label={t('gallery.acceptRift')} onPress={none} /><GhostButton label={t('gallery.later')} onPress={none} />
          </SystemPanel>
          <SystemAlert kicker={t('moment.riftOpenedKicker')} title={t('tutorial.2.title')} body={t('gallery.alertBody')} actionLabel={t('route.RiftWindow.primary')} onAction={none} />
        </Section>
        <Section title={t('gallery.text')}>{(['display', 'title', 'body', 'label', 'caption'] as const).map((v) => <Text key={v} variant={v}>{v}</Text>)}</Section>
        <Section title={t('gallery.button')}>
          <Button label={t('gallery.primary')} onPress={none} /><Button label={t('gallery.secondary')} variant="secondary" onPress={none} />
          <Button label={t('gallery.disabled')} disabled onPress={none} />
        </Section>
        <Section title={t('gallery.switchRow')}>
          <SwitchRow label={t('gallery.houseChat')} note={t('gallery.houseChatNote')} value={false} onValueChange={none} />
        </Section>
        <Section title={t('gallery.rankBadge')}><View style={styles.row}>{ranks.map((r) => <RankBadge key={r} rank={r} />)}</View></Section>
        <Section title={t('gallery.rankAvatar')}><View style={styles.row}>{ranks.map((r) => <RankAvatar key={r} rank={r} />)}</View></Section>
        <Section title={t('gallery.statBar')}>
          <StatBar name={t('stat.order')} value={12} max={20} /><StatBar name={t('stat.focus')} max={20} />
          <StatBar name={t('stat.vitality')} max={20} status="loading" /><StatBar name={t('stat.knowledge')} max={20} status="error" />
        </Section>
        <Section title={t('gallery.listRow')}>
          <ListRow title={t('tutorial.2.title')} subtitle="Due tonight" trailing={<RankBadge rank="C" />} trailingLabel="Rank C" onPress={none} />
          <ListRow title={t('gallery.kitchenSink')} status="loading" />
          <ListRow title={t('gallery.hallwayFloor')} status="error" onRetry={none} />
        </Section>
        <Section title={t('gallery.sheet')}>
          <Sheet visible modal={false} title={t('gallery.riftDetails')} kicker={t('gallery.assigned')} onClose={none}>
            <Text>{t('gallery.sheetBody')}</Text>
          </Sheet>
          <View style={styles.row}>
            {sheetStates.map((s, i) => (
              <Button key={s.kind} variant={sheetIdx === i ? 'primary' : 'secondary'} label={`Sheet ${s.kind}`} onPress={() => setSheetIdx(i)} />
            ))}
          </View>
          <Sheet visible modal={false} title={t('gallery.riftDetails')} state={sheetStates[sheetIdx]} onStateAction={none} />
        </Section>
        <Section title={t('gallery.toast')}>
          <Toast visible message="Rift sealed. +25 XP." actionLabel="View" onAction={none} />
          <Toast visible tone="error" message="Upload paused. Waiting for signal." onDismiss={none} />
        </Section>
        <Section title={t('gallery.systemWindow')}>
          <SystemWindow visible modal={false} title={t('route.RiftWindow.title')} kicker={t('tutorial.1.kicker')}><Text>{t('gallery.specimenBody')}</Text></SystemWindow>
        </Section>
        <Section title={t('gallery.signatureMoments')}>
          <RiftOpening surface="desk" rank="E" title={t('tutorial.2.title')} details={['Estimated 5 min · +40 XP']} actionLabel={t('gallery.acceptRift')} onAccept={none} />
          <ProofSeal status="approved" xpAwarded={40} announce={false} />
          <RankUpCeremony fromRank="E" toRank="D" before={{ discipline: 3, focus: 2, order: 4 }} after={{ discipline: 5, focus: 4, order: 7 }} onContinue={none} />
        </Section>
        <Section title={t('gallery.realityDiff')}>
          <RealityDiff before={{ id: 'before-1', label: t('gallery.deskBefore') }} after={{ id: 'after-1', label: t('gallery.deskAfter') }} />
        </Section>
        <Section title={t('gallery.states')}>{states.map((state) => <StateView key={state.kind} state={state} copy={copy} onAction={none} announce={false} />)}</Section>
      </ScrollView>
    </ThemeOverride>
  );
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <View style={styles.section}><Text variant="caption" muted>{title}</Text>{children}</View>
);

const styles = StyleSheet.create({
  content: { gap: space[6], padding: space[4] },
  section: { gap: space[3] },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
});
