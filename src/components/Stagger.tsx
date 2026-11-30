import React, { useCallback, useEffect, useState } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { STAGGER_CAP, STAGGER_ITEM, STAGGER_RISE, STAGGER_STEP } from '@/theme/motion';
import { shouldStagger, staggerDelay, staggerWindow } from './motionPlan';

type Entering = ReturnType<typeof FadeInDown.duration>;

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
    return FadeInDown.duration(STAGGER_ITEM.duration)
      .delay(staggerDelay(index, STAGGER_STEP, STAGGER_CAP))
      .easing(STAGGER_ITEM.easing)
      .withInitialValues({ opacity: 0, transform: [{ translateY: STAGGER_RISE }] });
  }, [reduced, open]);
}

// Wraps one card. Taps go straight through while it animates.
export function StaggerItem({ entering, style, children }: { entering: Entering | undefined; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  return <Animated.View entering={entering} style={style}>{children}</Animated.View>;
}
