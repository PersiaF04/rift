import type { PropsWithChildren } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '../theme/useTheme.ts';
import { actionContent, actionFooter } from './actionLayout.ts';

// Screen body whose ActionFooter sinks to the lower thumb zone.
export function ActionScroll({ children }: PropsWithChildren) {
  const { color } = useTheme();
  const { bottom } = useSafeAreaInsets();
  return (
    <ScrollView style={{ backgroundColor: color.ground }} contentContainerStyle={actionContent(bottom)}>
      {children}
    </ScrollView>
  );
}

// Last child of ActionScroll. Put the primary action last, nearest the thumb.
export function ActionFooter({ children }: PropsWithChildren) {
  return <View style={actionFooter}>{children}</View>;
}
