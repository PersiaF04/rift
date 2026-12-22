import { useEffect, useState } from 'react';
import { Animated } from 'react-native';

import { useReducedMotion } from '../a11y/useReducedMotion.ts';
import { Text } from '../ui/Text.tsx';
import { typedCount } from './entrance.ts';

// Untyped letters are laid out but transparent, so the heading holds its final size from the first frame.
export function TypedHeading({ text, progress }: { text: string; progress: Animated.Value }) {
  const reducedMotion = useReducedMotion();
  const [count, setCount] = useState(0);
  useEffect(() => {
    const id = progress.addListener(({ value }) => setCount(typedCount(text, value)));
    return () => progress.removeListener(id);
  }, [progress, text]);
  if (reducedMotion) return <Animated.View style={{ opacity: progress }}><Text variant="display">{text}</Text></Animated.View>;
  return (
    <Text variant="display" accessibilityLabel={text}>
      {text.slice(0, count)}
      <Text variant="display" accessibilityRole="none" style={{ color: 'transparent' }}>{text.slice(count)}</Text>
    </Text>
  );
}
