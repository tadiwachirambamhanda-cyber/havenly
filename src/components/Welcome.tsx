import React, { useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '@/components/Text';
import { RoofH, Wordmark } from '@/components/Brand';
import { BerryGradient } from '@/components/community/campus';
import { PrimaryButton, TextButton } from '@/components/housing/parts';
import { useTheme } from '@/lib/ThemeContext';
import { STAGGER_ITEM } from '@/theme/motion';
import { lightColors, type ColorTokens } from '@/theme/tokens';
import { WELCOME_LINE, WELCOME_TITLE } from './welcomeCopy';

// The welcome before the first-open questions (design/handoff/WelcomePremium.dc.html, Option 1 "Warm welcome").
// The top always sits on the berry gradient, in both themes, so its colours are fixed: white, and the light
// coralSoft for the wordmark's full stop.
const ON_BERRY = '#FFFFFF';

export default function Welcome({ onStart, onSignIn }: { onStart: () => void; onSignIn: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  // One short fade for the words; Reduce Motion shows them at once.
  const entering = reduced ? undefined : FadeIn.duration(STAGGER_ITEM.duration).easing(STAGGER_ITEM.easing);

  return (
    <View style={styles.container}>
      <BerryGradient style={[styles.top, { paddingTop: insets.top + 22 }]}>
        <View style={styles.inner}>
          <View style={styles.logo}>
            <RoofH size={30} color={ON_BERRY} />
            <Wordmark size={24} color={ON_BERRY} dotColor={lightColors.coralSoft} />
          </View>
          <Animated.View entering={entering} style={styles.words}>
            <Text style={styles.title} accessibilityRole="header">{WELCOME_TITLE}</Text>
            <Text style={styles.line}>{WELCOME_LINE}</Text>
          </Animated.View>
        </View>
      </BerryGradient>
      <View style={[styles.bottom, { paddingBottom: insets.bottom + 16 }]}>
        <View style={[styles.inner, styles.actions]}>
          <PrimaryButton label="Get started" onPress={onStart} />
          <TextButton label="I already have an account" onPress={onSignIn} style={styles.signIn} />
        </View>
      </View>
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.sand },
    top: { flex: 1, paddingBottom: 28, paddingHorizontal: 20, alignItems: 'center' },
    inner: { flex: 1, width: '100%', maxWidth: 560 },
    logo: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    words: { marginTop: 'auto', gap: 10 },
    title: { fontFamily: 'SchibstedGrotesk_800ExtraBold', fontSize: 30, lineHeight: 34, letterSpacing: -0.6, color: ON_BERRY },
    line: { fontFamily: 'HankenGrotesk_600SemiBold', fontSize: 16, lineHeight: 23, color: ON_BERRY, opacity: 0.9 },
    bottom: { backgroundColor: colors.sand, paddingTop: 16, paddingHorizontal: 20, alignItems: 'center' },
    actions: { flex: 0, gap: 6 },
    signIn: { alignSelf: 'center' },
  });
}
