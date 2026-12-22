import { StyleSheet, View, type DimensionValue } from 'react-native';

import { t } from '../i18n/index.ts';
import { border, radius, space } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';
import { Text } from '../ui/Text.tsx';
import { blockOpacity, mosaics, type Mosaic, type Subject } from './scene.ts';

const pct = (n: number): DimensionValue => `${n}%`;
const labels: Record<Subject, string> = { face: t('lensScene.face'), screen: t('lensScene.screen'), papers: t('lensScene.papers') };

function Blurred({ m }: { m: Mosaic }) {
  const { color } = useTheme();
  return (
    <>
      <View style={[styles.mosaic, { left: pct(m.left), top: pct(m.top), width: pct(m.width), height: pct(m.height), borderColor: color.action, backgroundColor: color.ground }]}>
        {Array.from({ length: m.rows }, (_, row) => (
          <View key={row} style={styles.row}>
            {Array.from({ length: m.cols }, (_, col) => (
              <View key={col} style={[styles.block, { backgroundColor: color.border, opacity: blockOpacity(row, col) }]} />
            ))}
          </View>
        ))}
      </View>
      <Text variant="label" style={[styles.label, { left: pct(m.left), bottom: pct(101 - m.top), color: color.action }]}>{labels[m.subject]}</Text>
    </>
  );
}

// What the Lens keeps: the desk in outline, with the face, screen and papers already pixelated.
export function LensScene() {
  const { color } = useTheme();
  const line = { borderColor: color.textMuted };
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={t('lensScene.label')} style={[styles.scene, { backgroundColor: color.ground, borderColor: color.border }]}>
      <View style={[styles.shoulders, line]} />
      <View style={[styles.stand, line]} />
      <View style={[styles.desk, line, { backgroundColor: color.surface }]} />
      <View style={[styles.leg, styles.legLeft, line]} />
      <View style={[styles.leg, styles.legRight, line]} />
      {mosaics.map((m) => <Blurred key={m.subject} m={m} />)}
    </View>
  );
}

const styles = StyleSheet.create({
  scene: { flexGrow: 1, minHeight: space[12] * 6, borderWidth: border.thin, borderRadius: radius.md, overflow: 'hidden' },
  shoulders: { position: 'absolute', left: '56%', top: '39%', width: '36%', height: '33%', borderWidth: border.thin, borderTopLeftRadius: radius.md, borderTopRightRadius: radius.md },
  stand: { position: 'absolute', left: '28%', top: '62%', width: '4%', height: '10%', borderWidth: border.thin },
  desk: { position: 'absolute', left: '5%', top: '72%', width: '90%', height: '5%', borderWidth: border.thin, borderRadius: radius.sm },
  leg: { position: 'absolute', top: '77%', width: '4%', height: '19%', borderWidth: border.thin, borderTopWidth: 0 },
  legLeft: { left: '9%' },
  legRight: { right: '9%' },
  mosaic: { position: 'absolute', borderWidth: border.thin, borderRadius: radius.sm, overflow: 'hidden' },
  row: { flex: 1, flexDirection: 'row' },
  block: { flex: 1 },
  label: { position: 'absolute' },
});
