import React, { useEffect, useMemo } from 'react';
import Animated, {
  Easing, interpolateColor, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue,
} from 'react-native-reanimated';
import { View, StyleSheet, ScrollView } from 'react-native';
import { Text } from '@/components/Text';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '@/components/Icon';
import { PrimaryButton, TextButton } from '@/components/housing/parts';
import { useTheme } from '@/lib/ThemeContext';
import { formatMonth } from '@/lib/housing';
import { spacing } from '@/theme/tokens';
import { SENT_BADGE, SENT_RISE, SENT_STEPS, SENT_TEXT } from '@/theme/motion';
import { sentSchedule, slotProgress, type Slot } from '@/components/motionPlan';
import type { ColorTokens } from '@/theme/tokens';
import type { RootStackParamList } from '@/navigation/RootNavigator';

type Route = RouteProp<RootStackParamList, 'HousingEnquirySent'>;

// The opening timeline (about 780ms): check circle, then title and summary, then the three steps.
const TIMELINE = sentSchedule(SENT_BADGE, SENT_TEXT, SENT_STEPS, 3);

// Fades a part in and lifts it the last few pixels while its slot on the timeline runs.
function useRise(clock: SharedValue<number>, slot: Slot) {
  return useAnimatedStyle(() => {
    const p = slotProgress(slot, clock.value);
    return { opacity: p, transform: [{ translateY: (1 - p) * SENT_RISE }] };
  });
}
type Nav = NativeStackNavigationProp<RootStackParamList>;

interface Step {
  title: string;
  detail?: string;
  state: 'done' | 'next' | 'later';
}

// The moment a student asks about a room is the one that matters most to the
// housing side of Havenly, so it ends on a screen that says what happened
// and what happens next, as a short timeline, instead of a brief pop-up and a silent return.
export default function HousingEnquirySentScreen() {
  const navigation = useNavigation<Nav>();
  const { residenceName, kind, moveIn, groupSize } = useRoute<Route>().params;
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const isViewing = kind === 'viewing';

  // One clock runs the whole opening, like a timeline: each part reads its own slot from it. With Reduce
  // Motion the clock starts at the end, so everything is simply there. The buttons below never wait.
  const reduceMotion = useReducedMotion();
  const clock = useSharedValue(reduceMotion ? TIMELINE.end : 0);
  useEffect(() => {
    if (reduceMotion) { clock.value = TIMELINE.end; return; }
    clock.value = withTiming(TIMELINE.end, { duration: TIMELINE.end, easing: Easing.linear });
  }, [clock, reduceMotion]);
  const badgeStyle = useAnimatedStyle(() => {
    const p = slotProgress(TIMELINE.badge, clock.value);
    return { opacity: p, transform: [{ scale: 0.6 + 0.4 * p }] };
  });
  const titleStyle = useRise(clock, TIMELINE.title);
  const summaryStyle = useRise(clock, TIMELINE.summary);
  const step0 = useRise(clock, TIMELINE.steps[0]);
  const step1 = useRise(clock, TIMELINE.steps[1]);
  const step2 = useRise(clock, TIMELINE.steps[2]);
  const stepStyles = [step0, step1, step2];
  // Step 1's tick fills mint as the step appears: the circle goes from the empty tint to mint, the tick grows in.
  const mintFrom = colors.tintBg;
  const mintTo = colors.mintFill;
  const tickFill = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(slotProgress(TIMELINE.steps[0], clock.value), [0, 1], [mintFrom, mintTo]),
  }));
  const tickGrow = useAnimatedStyle(() => {
    const p = slotProgress(TIMELINE.steps[0], clock.value);
    return { opacity: p, transform: [{ scale: 0.4 + 0.6 * p }] };
  });

  const steps: Step[] = [
    { title: 'Sent to Havenly', detail: 'Just now', state: 'done' },
    {
      title: groupSize ? `We pass your group’s details (${groupSize} people) to ${residenceName}` : 'We pass it to the residence',
      state: 'next',
    },
    {
      title: `They get in touch${isViewing ? ' or book your viewing' : ''}`,
      detail: groupSize ? 'Everyone in the group will see it in Notifications' : 'You’ll see it in Notifications',
      state: 'later',
    },
  ];

  const dot = (step: Step, n: number) => {
    if (step.state === 'done') {
      return (
        <Animated.View style={[styles.dot, tickFill]}>
          <Animated.View style={tickGrow}><Icon name="check" size={13} color={colors.mintOn} /></Animated.View>
        </Animated.View>
      );
    }
    const next = step.state === 'next';
    return (
      <View style={[styles.dot, { backgroundColor: next ? colors.coralSoft : colors.tintBg }]}>
        <Text style={[styles.dotText, { color: next ? colors.coral : colors.inkSoft }]}>{n}</Text>
      </View>
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top + 40, paddingBottom: insets.bottom + 16 }]}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.body}>
        <Animated.View style={[styles.badge, badgeStyle]} importantForAccessibility="no" accessibilityElementsHidden>
          <Icon name="check" size={26} color={colors.mintText} />
        </Animated.View>
        <Animated.View style={titleStyle}>
          <Text style={styles.title} accessibilityRole="header">{groupSize ? 'Group enquiry sent' : isViewing ? 'Viewing request sent' : 'Question sent'}</Text>
        </Animated.View>
        <Animated.View style={summaryStyle}>
          <Text style={styles.summary}>
            {residenceName}
            {isViewing ? ` · move-in ${formatMonth(moveIn)}` : ''}
          </Text>
        </Animated.View>

        <View style={styles.steps}>
          {steps.map((step, i) => (
            <Animated.View
              key={i}
              style={[styles.step, stepStyles[i]]}
              accessible
              accessibilityLabel={`Step ${i + 1} of ${steps.length}${step.state === 'done' ? ', done' : ''}: ${step.title}${step.detail ? `. ${step.detail}` : ''}`}
            >
              {dot(step, i + 1)}
              <View style={{ flex: 1 }}>
                <Text style={styles.stepTitle}>{step.title}</Text>
                {step.detail ? <Text style={styles.stepDetail}>{step.detail}</Text> : null}
              </View>
            </Animated.View>
          ))}
        </View>
      </ScrollView>

      <PrimaryButton label="See my enquiries" onPress={() => navigation.replace('MyEnquiries')} />
      <TextButton label="Keep browsing" onPress={() => navigation.goBack()} style={styles.keepBrowsing} />
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.sand, paddingHorizontal: spacing.lg },
    body: { alignItems: 'flex-start', paddingBottom: 24 },
    badge: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.mintBg, alignItems: 'center', justifyContent: 'center' },
    title: { fontFamily: 'SchibstedGrotesk_800ExtraBold', fontSize: 24, lineHeight: 30, letterSpacing: -0.5, color: colors.ink, marginTop: 16 },
    summary: { fontSize: 14, lineHeight: 19, color: colors.inkSoft, marginTop: 4 },
    steps: { gap: 18, marginTop: 28, alignSelf: 'stretch' },
    step: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
    dot: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: -1 },
    dotText: { fontFamily: 'HankenGrotesk_800ExtraBold', fontSize: 12 },
    stepTitle: { fontFamily: 'HankenGrotesk_700Bold', fontSize: 15, lineHeight: 21, color: colors.ink },
    stepDetail: { fontSize: 14, lineHeight: 19, color: colors.inkSoft, marginTop: 1 },
    keepBrowsing: { alignSelf: 'center', marginTop: 6 },
  });
}
