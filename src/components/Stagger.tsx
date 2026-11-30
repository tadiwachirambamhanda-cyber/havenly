import React, { useCallback, useEffect, useState } from 'react';
import { Platform, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeIn, FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { STAGGER_CAP, STAGGER_ITEM, STAGGER_RISE, STAGGER_STEP } from '@/theme/motion';
import { shouldStagger, staggerDelay, staggerWindow } from './motionPlan';

type Entering = ReturnType<typeof FadeInDown.duration> | ReturnType<typeof FadeIn.duration>;

// The list stagger shared by Saved, My enquiries and Notifications. Cards that mount in a short window after
// the list first shows fade in and rise a little, one after another (capped at the sixth). Pull-to-refresh,
// coming back to the screen and later re-renders keep the same cards mounted, so nothing animates again; cards
// that mount after the window (scrolled into view later, added later) just appear. Reduce Motion: no animation.
//
// `ready` is true once the real list (not the loading skeleton) is on screen.
export function useFirstLoadStagger(ready: boolean): (index: number) => Entering | undefined {
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(true);

  useEffect(() => {
    if (!ready || !open) return;
    const id = setTimeout(() => setOpen(false), staggerWindow(STAGGER_STEP, STAGGER_CAP, STAGGER_ITEM.duration));
    return () => clearTimeout(id);
  }, [ready, open]);

  return useCallback((index: number) => {
    if (!shouldStagger(reduced, open)) return undefined;
    const delay = staggerDelay(index, STAGGER_STEP, STAGGER_CAP);
    // On the web, Reanimated only handles its built-in entering animations cleanly: a custom start (the 8px rise)
    // gets pinned in place with position: absolute once it ends, and rows inside a clipped card disappear.
    // So the web gets the same stagger as a plain fade; iOS and Android also rise 8px.
    if (Platform.OS === 'web') return FadeIn.duration(STAGGER_ITEM.duration).delay(delay).easing(STAGGER_ITEM.easing);
    return FadeInDown.duration(STAGGER_ITEM.duration)
      .delay(delay)
      .easing(STAGGER_ITEM.easing)
      .withInitialValues({ opacity: 0, transform: [{ translateY: STAGGER_RISE }] });
  }, [reduced, open]);
}

// Wraps one card. Taps go straight through while it animates.
export function StaggerItem({ entering, style, children }: { entering: Entering | undefined; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  return <Animated.View entering={entering} style={style}>{children}</Animated.View>;
}
