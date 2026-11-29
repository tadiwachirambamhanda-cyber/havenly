import React, { useMemo } from 'react';
import { View, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { Text } from '@/components/Text';
import Icon from '@/components/Icon';
import AnimatedPressable from '@/components/AnimatedPressable';
import { useTheme } from '@/lib/ThemeContext';
import { TIP_TEXT, type TipId } from '@/lib/tips';
import type { ColorTokens } from '@/theme/tokens';

interface Props {
  id: TipId;
  onDismiss: () => void;
  // Mint by default; 'quiet' next to something that is already mint (the rent split panel).
  tone?: 'mint' | 'quiet';
  style?: StyleProp<ViewStyle>;
}

// A small one-time tip card: one line and a ✕. It sits in the page flow, so it never covers anything,
// and it only fades in when reduced motion is off. Whether to show it is decided by tipsStore.ts.
export default function OneTimeTip({ id, onDismiss, tone = 'mint', style }: Props) {
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const s = useMemo(() => styles(colors, tone), [colors, tone]);
  return (
    <Animated.View
      entering={reduceMotion ? undefined : FadeIn.duration(220)}
      style={[s.card, style]}
      accessibilityLiveRegion="polite"
    >
      <View style={s.textWrap} accessible accessibilityLabel={`Tip: ${TIP_TEXT[id]}`}>
        <Text style={s.text}>{TIP_TEXT[id]}</Text>
      </View>
      <AnimatedPressable
        onPress={onDismiss} style={s.close} scaleTo={0.92} hitSlop={4}
        accessibilityRole="button" accessibilityLabel="Dismiss tip"
      >
        <Icon name="x" size={16} color={tone === 'mint' ? colors.mintText : colors.tintText} />
      </AnimatedPressable>
    </Animated.View>
  );
}

function styles(colors: ColorTokens, tone: 'mint' | 'quiet') {
  const bg = tone === 'mint' ? colors.mintBg : colors.tintBg;
  const fg = tone === 'mint' ? colors.mintText : colors.tintText;
  return StyleSheet.create({
    card: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: bg, borderRadius: 22, paddingLeft: 16, paddingRight: 4, paddingVertical: 4, minHeight: 52 },
    textWrap: { flex: 1, paddingVertical: 8 },
    text: { fontFamily: 'HankenGrotesk_600SemiBold', fontSize: 14, lineHeight: 19, color: fg },
    close: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  });
}
