import React, { useMemo, useState } from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, TextInput } from '@/components/Text';
import AnimatedPressable from '@/components/AnimatedPressable';
import Icon from '@/components/Icon';
import { FIELD_RADIUS, MAIN_RADIUS, PrimaryButton, TextButton } from '@/components/housing/parts';
import { useTheme } from '@/lib/ThemeContext';
import { haptics } from '@/lib/haptics';
import { formatMonth } from '@/lib/housing';
import {
  BUDGET_OPTIONS, KIND_OPTIONS, MOVE_IN_UNSURE, STEP_COUNT, moveInMonths, universityChoices, type FirstOpenAnswers,
} from '@/lib/firstOpen';
import type { ColorTokens } from '@/theme/tokens';

interface Props {
  initial: FirstOpenAnswers;
  // Called after the last step (answered or skipped) with every answer given.
  onFinish: (answers: FirstOpenAnswers) => void;
  // Back on the first step (only when the steps were opened to change answers).
  onExit?: () => void;
  // What the back control says on the first step: "Close" when changing answers, "Back" to the welcome.
  exitLabel?: string;
  // One line under the buttons: where the answers are kept.
  note: string;
  busy?: boolean;
  error?: React.ReactNode;
}

const STEPS = [
  { key: 'university', title: 'Where do you study?', sub: 'We show the places closest to your campus first.' },
  { key: 'budget', title: 'What is your monthly budget?', sub: 'Your share of the rent each month.' },
  { key: 'moveIn', title: 'When do you want to move in?', sub: 'You can change this later.' },
  { key: 'kind', title: 'What kind of place?', sub: 'We start your search with it. One tap shows everything.' },
] as const;

// The four first-open questions, one per step, each with Skip, a progress line and a back control
// (design/handoff/WelcomePremium.dc.html, Option 1: big answer cards, Skip and Next in a bottom bar).
export default function FirstOpenSteps({ initial, onFinish, onExit, exitLabel = 'Close', note, busy, error }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<FirstOpenAnswers>(initial);
  // The pick on the current step, before Continue confirms it.
  const [pick, setPick] = useState<string | undefined>(initial.university);
  const [query, setQuery] = useState('');
  const months = useMemo(() => moveInMonths(), []);
  const universities = useMemo(() => universityChoices(query), [query]);
  const info = STEPS[step];

  const current = (a: FirstOpenAnswers, i: number): string | undefined => {
    const k = STEPS[i].key;
    return a[k];
  };

  const go = (next: FirstOpenAnswers, to: number) => {
    setAnswers(next);
    if (to >= STEP_COUNT) { onFinish(next); return; }
    setStep(to);
    setPick(current(next, to));
    setQuery('');
  };

  const confirm = () => {
    if (pick == null) return;
    haptics.tap();
    go({ ...answers, [info.key]: pick } as FirstOpenAnswers, step + 1);
  };

  const skip = () => {
    const next = { ...answers };
    delete next[info.key];
    go(next, step + 1);
  };

  const back = () => {
    if (step === 0) { onExit?.(); return; }
    // Keep whatever was picked here, so going back and forward again does not lose it.
    const next = pick != null ? ({ ...answers, [info.key]: pick } as FirstOpenAnswers) : answers;
    setAnswers(next);
    setStep(step - 1);
    setPick(current(next, step - 1));
    setQuery('');
  };

  const option = (key: string, label: string) => {
    const on = pick === key;
    return (
      <AnimatedPressable
        key={key}
        style={[styles.option, on && styles.optionOn]}
        scaleTo={0.99}
        onPress={() => { haptics.tap(); setPick(key); }}
        accessibilityRole="radio"
        accessibilityState={{ checked: on }}
        accessibilityLabel={label}
      >
        <Text style={[styles.optionText, on && styles.optionTextOn]}>{label}</Text>
        {on ? <Icon name="check" size={18} color={colors.sand} /> : null}
      </AnimatedPressable>
    );
  };

  let body: React.ReactNode;
  if (info.key === 'university') {
    body = (
      <>
        <View style={styles.search}>
          <Icon name="search" size={18} color={colors.inkSoft} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search universities"
            placeholderTextColor={colors.inkSoft}
            value={query}
            onChangeText={setQuery}
            accessibilityLabel="Search universities"
            maxLength={60}
          />
        </View>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
          {universities.length ? universities.map((u) => option(u.name, u.name)) : (
            <Text style={styles.none}>No university matches “{query.trim()}”. Try a shorter name, or skip this question.</Text>
          )}
        </ScrollView>
      </>
    );
  } else {
    const opts = info.key === 'budget'
      ? BUDGET_OPTIONS.map((o) => ({ key: o.key, label: o.label }))
      : info.key === 'moveIn'
        ? [...months.map((m) => ({ key: m, label: formatMonth(m) })), { key: MOVE_IN_UNSURE, label: 'Not sure' }]
        : KIND_OPTIONS;
    body = (
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.list}>
        <View accessibilityRole="radiogroup" style={{ gap: 10 }}>{opts.map((o) => option(o.key, o.label))}</View>
      </ScrollView>
    );
  }

  const showBack = step > 0 || !!onExit;

  return (
    <View style={[styles.container, { paddingTop: insets.top + 12 }]}>
      <View style={styles.inner}>
        <View style={styles.top}>
          {showBack ? (
            <AnimatedPressable style={styles.back} onPress={back} accessibilityRole="button" accessibilityLabel={step === 0 ? exitLabel : 'Back'} hitSlop={8}>
              <Icon name="arrow-left" size={18} color={colors.ink} />
            </AnimatedPressable>
          ) : null}
          {/* The progress line: reached steps in berry, the rest in the line colour. Screen readers hear "Step N of 4". */}
          <View
            style={styles.bars}
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={`Step ${step + 1} of ${STEP_COUNT}`}
            accessibilityValue={{ min: 1, max: STEP_COUNT, now: step + 1, text: `Step ${step + 1} of ${STEP_COUNT}` }}
          >
            {STEPS.map((s, i) => <View key={s.key} style={[styles.bar, i <= step && styles.barOn]} />)}
          </View>
        </View>

        <Text style={styles.title} accessibilityRole="header">{info.title}</Text>
        <Text style={styles.sub}>{info.sub}</Text>

        <View style={{ flex: 1, marginTop: 18 }}>{body}</View>

        <View style={[styles.foot, { paddingBottom: insets.bottom + 12 }]}>
          {error ? <View style={{ marginBottom: 10 }}>{error}</View> : null}
          <View style={styles.bar2}>
            <TextButton label="Skip" onPress={skip} disabled={busy} accessibilityLabel={`Skip this question, step ${step + 1} of ${STEP_COUNT}`} />
            <PrimaryButton
              label={step === STEP_COUNT - 1 ? 'Show my places' : 'Next'}
              onPress={confirm}
              disabled={pick == null || busy}
              loading={busy}
              style={styles.next}
            />
          </View>
          <Text style={styles.note}>{note}</Text>
        </View>
      </View>
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.sand, alignItems: 'center' },
    inner: { flex: 1, width: '100%', maxWidth: 560, paddingHorizontal: 20 },
    top: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 44 },
    back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
    bars: { flex: 1, flexDirection: 'row', gap: 6, minHeight: 44, alignItems: 'center' },
    bar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.line },
    barOn: { backgroundColor: colors.coralFill },
    title: { fontFamily: 'SchibstedGrotesk_800ExtraBold', fontSize: 24, lineHeight: 29, letterSpacing: -0.5, color: colors.ink, marginTop: 22 },
    sub: { fontSize: 15, lineHeight: 21, color: colors.inkSoft, marginTop: 6 },
    search: {
      flexDirection: 'row', alignItems: 'center', gap: 10, height: 52, paddingHorizontal: 16, marginBottom: 12,
      borderRadius: FIELD_RADIUS, borderWidth: 1.5, borderColor: colors.fieldLine, backgroundColor: colors.white,
    },
    searchInput: { flex: 1, fontFamily: 'HankenGrotesk_500Medium', fontSize: 15, color: colors.ink, height: 50, outlineStyle: 'none' } as never,
    list: { gap: 10, paddingBottom: 12 },
    // Answer cards: white with a hairline; the chosen one is filled ink with light text and a check.
    option: {
      minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 16, paddingVertical: 12,
      borderRadius: MAIN_RADIUS, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white,
    },
    optionOn: { backgroundColor: colors.ink, borderColor: colors.ink },
    optionText: { flex: 1, fontFamily: 'HankenGrotesk_700Bold', fontSize: 15, color: colors.ink },
    optionTextOn: { color: colors.sand },
    none: { fontSize: 15, lineHeight: 21, color: colors.inkSoft, paddingVertical: 8 },
    foot: { paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.line, marginHorizontal: -20, paddingHorizontal: 20 },
    bar2: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 },
    next: { minWidth: 132 },
    note: { fontSize: 13, lineHeight: 18, color: colors.inkSoft, marginTop: 6 },
  });
}
