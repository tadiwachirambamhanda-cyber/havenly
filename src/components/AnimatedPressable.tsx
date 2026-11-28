import React from 'react';
import { Pressable, StyleSheet, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { PRESS_IN, PRESS_OUT } from '@/theme/motion';

const Base = Animated.createAnimatedComponent(Pressable);

interface Props extends Omit<PressableProps, 'style'> {
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
  // Fades to this while held, for text-only buttons where a small scale alone is hard to see.
  dimTo?: number;
  children?: React.ReactNode;
}

// The one press-feedback primitive for the whole app: buttons and cards
// settle slightly into a tap rather than firing with no physical feedback.
// Kept small (0.97 default, 0.92 at most for small icon buttons); a big
// bouncy squish on everything reads as a template effect.
export default function AnimatedPressable({ style, scaleTo = 0.97, dimTo = 1, onPressIn, onPressOut, children, ...rest }: Props) {
  const scale = useSharedValue(1);
  const dim = useSharedValue(1);
  // Opacity is only animated for dimming buttons, and then on top of any opacity set in `style` (a disabled
  // button's), so the animated value never hides that state.
  const baseOpacity = StyleSheet.flatten(style)?.opacity ?? 1;
  const animatedStyle = useAnimatedStyle(() => (dimTo < 1 ? { transform: [{ scale: scale.value }], opacity: baseOpacity * dim.value } : { transform: [{ scale: scale.value }] }));

  return (
    <Base
      style={[style, animatedStyle]}
      onPressIn={(e) => {
        scale.set(withTiming(scaleTo, PRESS_IN));
        if (dimTo < 1) dim.set(withTiming(dimTo, PRESS_IN));
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        scale.set(withTiming(1, PRESS_OUT));
        if (dimTo < 1) dim.set(withTiming(1, PRESS_OUT));
        onPressOut?.(e);
      }}
      {...rest}
    >
      {children}
    </Base>
  );
}
