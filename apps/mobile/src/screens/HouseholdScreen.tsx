import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useEffect, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import { createKeyFactory } from '../api/idempotency.ts';
import type { ParamList } from '../navigation/linking.ts';
import type { RouteName } from '../navigation/routes.ts';
import { provider } from '../providers/index.ts';
import { space } from '../theme/tokens.ts';
import { Text } from '../ui/Text.tsx';
import { StubScreen } from './StubScreen.tsx';

const newKey = createKeyFactory(randomUUID);
const label = 'The Keeper posts in the house chat';
const notes = { failed: "That didn't save. Try again.",
  on: 'On. Posting starts once your house chat is linked. Never proof photos.', off: 'Off. Nothing is posted.' };

// S13 plus the house-chat opt-in (E6.R6): off by default, per household, never proof photos.
export function HouseholdScreen(props: NativeStackScreenProps<ParamList, RouteName>) {
  return <StubScreen {...props}><HouseChatToggle /></StubScreen>;
}

function HouseChatToggle() {
  const [on, setOn] = useState<boolean>();
  const [failed, setFailed] = useState(false);
  useEffect(() => { provider.getHousehold().then((r) => r.ok && r.value && setOn(r.value.chatOptIn)); }, []);
  if (on === undefined) return null;
  const change = async (next: boolean) => {
    const key = newKey();
    setOn(next);
    const r = await provider.setChatOptIn(next, key);
    setFailed(!r.ok);
    setOn(r.ok ? r.value.chatOptIn : !next);
  };
  return (
    <View style={styles.row}>
      <View style={styles.text}>
        <Text variant="label">{label}</Text>
        <Text variant="caption" muted accessibilityLiveRegion="polite">{notes[failed ? 'failed' : on ? 'on' : 'off']}</Text>
      </View>
      <Switch value={on} onValueChange={change} accessibilityLabel={label} />
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: space[3] }, text: { flex: 1, gap: space[1] } });
