import { Easing } from 'react-native-reanimated';
import { Easing as RnEasing } from 'react-native';

// One set of motion settings for the whole app. Everything is a short timed move that ends exactly where it
// should and never overshoots. Springs were removed because with React Native 0.88 and Reanimated 4.7 they
// swung far past the target and kept wobbling for over a second (the tab highlight left the bar entirely).

// The highlight that slides between the tabs.
export const TAB_SLIDE = { duration: 260, easing: Easing.out(Easing.cubic) } as const;

// A button or card settling into a tap, and coming back.
export const PRESS_IN = { duration: 90, easing: Easing.out(Easing.quad) } as const;
export const PRESS_OUT = { duration: 150, easing: Easing.out(Easing.quad) } as const;

// The little pop when a heart is saved (the one deliberate bounce: up, then straight back to 1).
export const HEART_UP = { duration: 110, easing: Easing.out(Easing.quad) } as const;
export const HEART_DOWN = { duration: 170, easing: Easing.inOut(Easing.quad) } as const;
export const HEART_PEAK = 1.28;

// Sheets sliding up from the bottom.
export const SHEET_IN = { duration: 260, easing: Easing.out(Easing.cubic) } as const;

// The same two for React Native's own Animated (the toast, the swipe-to-act rows).
export const RN_SETTLE = { duration: 200, easing: RnEasing.out(RnEasing.cubic) } as const;
export const RN_TOAST_IN = { duration: 240, easing: RnEasing.out(RnEasing.cubic) } as const;

// Lists (Saved, My enquiries, Notifications): on the first load only, each card fades in and rises a little,
// one after another. Cards after the sixth come in with the sixth, so a long list never waits.
export const STAGGER_STEP = 50;
export const STAGGER_CAP = 6;
export const STAGGER_RISE = 8;
// The ease-out cubic curve written as a bezier, because Reanimated's web layout animations only keep bezier
// curves (Easing.out(Easing.cubic) turns linear there). Its y never passes 1, so nothing overshoots.
export const STAGGER_ITEM = { duration: 220, easing: Easing.bezier(0.33, 1, 0.68, 1) } as const;

// An AED amount rolling from its old value to its new one (ease-out, ends exactly on the target).
export const ROLL = { duration: 300 } as const;

// "Enquiry sent": one short timeline. The check circle first, then the title and summary, then the three steps
// one after another (step 1's tick fills as it appears). All times in ms from opening; the buttons never wait.
export const SENT_BADGE = { at: 0, duration: 240 } as const;
export const SENT_TEXT = { at: 160, gap: 60, duration: 220 } as const;
export const SENT_STEPS = { at: 360, gap: 100, duration: 220 } as const;
export const SENT_RISE = 8;
