import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { randomUUID } from 'expo-crypto';
import { useEffect, useState } from 'react';

import { createKeyFactory } from '../api/idempotency.ts';
import type { HouseChatLinkInfo } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import type { ParamList } from '../navigation/linking.ts';
import type { RouteName } from '../navigation/routes.ts';
import { provider } from '../providers/index.ts';
import { SwitchRow } from '../ui/SwitchRow.tsx';
import { houseChatNote } from './houseChatNote.ts';
import { StubScreen } from './StubScreen.tsx';

const newKey = createKeyFactory(randomUUID);
const label = t('household.chatLabel');

// S13 plus the house-chat opt-in (E6.R6): off by default, per household, never proof photos.
export function HouseholdScreen(props: NativeStackScreenProps<ParamList, RouteName>) {
  return <StubScreen {...props}><HouseChatToggle /></StubScreen>;
}

function HouseChatToggle() {
  const [on, setOn] = useState<boolean>();
  const [chatLink, setChatLink] = useState<HouseChatLinkInfo | null | undefined>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    provider.getHousehold().then((r) => { if (r.ok && r.value) { setOn(r.value.chatOptIn); setChatLink(r.value.chatLink ?? null); } });
  }, []);
  if (on === undefined) return null;
  const change = async (next: boolean) => {
    const key = newKey();
    setOn(next);
    const r = await provider.setChatOptIn(next, key);
    setFailed(!r.ok);
    setOn(r.ok ? r.value.chatOptIn : !next);
    if (r.ok) setChatLink(r.value.chatLink ?? null);
  };
  return <SwitchRow label={label} value={on} onValueChange={change} note={houseChatNote({ on, failed, chatLink })} />;
}
