import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type TextStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { Text } from '@/components/Text';
import { formatAed } from '@/lib/housing';
import { ROLL } from '@/theme/motion';
import { rollFrom, rollValues } from './motionPlan';

interface Props {
  // The amounts to show: one, or two for a range (min and max). Whole AED.
  values: number[];
  // Turns the amounts into the line of text. Defaults to "AED 1,234" for one amount.
  format?: (values: number[]) => string;
  // Roll up from these on first show (for example [0]). Without it the first value just shows.
  from?: number[];
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}

const defaultFormat = (v: number[]) => formatAed(v[0] ?? 0);
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// An AED amount that rolls from its old value to its new one in about 300ms (ease-out) and ends exactly on the
// formatted target. Same text style as a plain Text. Reduce Motion: it jumps straight to the new value.
// Screen readers only ever get the final value, never the in-between frames.
export default function RollingAed({ values, format = defaultFormat, from, style, numberOfLines }: Props) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState<number[]>(from && !reduced ? from : values);
  const shownRef = useRef(shown);
  const key = values.join(',');

  useEffect(() => {
    const target = key.split(',').map(Number);
    const start = rollFrom(shownRef.current, target, reduced);
    const show = (v: number[]) => { shownRef.current = v; setShown(v); };
    if (!start) { show(target); return; }
    // The clock starts on the first frame actually drawn, not when the effect runs: right after a screen opens
    // the first frame can be a few hundred ms away, and the roll would otherwise be over before it is seen.
    let t0 = -1;
    let frame = 0;
    const tick = () => {
      if (t0 < 0) t0 = now();
      const t = (now() - t0) / ROLL.duration;
      show(rollValues(start, target, t));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    // A new target mid-roll starts from whatever is on screen now.
    return () => cancelAnimationFrame(frame);
  }, [key, reduced]);

  const finalText = format(values);
  const visible = format(shown);

  if (Platform.OS === 'web') {
    // On the web a live region reads the text itself, so the moving text is hidden from screen readers and a
    // visually hidden copy carries the final value.
    return (
      <View style={styles.webWrap}>
        <Text style={[style, styles.tabular]} numberOfLines={numberOfLines} aria-hidden>{visible}</Text>
        <Text style={styles.srOnly}>{finalText}</Text>
      </View>
    );
  }
  // On iOS and Android the label is what is read, and it only changes once, to the final value.
  return (
    <Text style={[style, styles.tabular]} numberOfLines={numberOfLines} accessibilityLabel={finalText}>{visible}</Text>
  );
}

const styles = StyleSheet.create({
  // Digits keep the same width while they roll, so the line does not wobble.
  tabular: { fontVariant: ['tabular-nums'] },
  // The wrapper may shrink inside a row, like the Text it stands in for.
  webWrap: { flexShrink: 1, minWidth: 0 },
  srOnly: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
});
