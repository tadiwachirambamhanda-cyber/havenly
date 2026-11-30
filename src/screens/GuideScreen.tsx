import React, { useMemo } from 'react';
import { View, StyleSheet, ScrollView, Linking } from 'react-native';
import { Text } from '@/components/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '@/components/Icon';
import BackButton from '@/components/BackButton';
import AnimatedPressable from '@/components/AnimatedPressable';
import { useFirstLoadStagger, StaggerItem } from '@/components/Stagger';
import { Notice } from '@/components/housing/parts';
import { GUIDE_DISCLAIMER, GUIDE_SECTIONS, GUIDE_SOURCES } from '@/constants/rentingGuide';
import { useTheme } from '@/lib/ThemeContext';
import { spacing } from '@/theme/tokens';
import type { ColorTokens } from '@/theme/tokens';

// Renting in Dubai: a plain guide for a first-time student renter. Open to everyone, no account needed.
// Read as an article: every point is a full sentence with no short title, so the sections stay open
// (rows that expand would need new headings and hide text from find-in-page on the web).
export default function GuideScreen() {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const stagger = useFirstLoadStagger(true);

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 48 }}>
        <View style={[styles.column, { paddingTop: insets.top + 8 }]}>
          <BackButton style={styles.back}><Icon name="arrow-left" size={17} color={colors.ink} /></BackButton>

          <Text style={styles.eyebrow}>The guide</Text>
          <Text style={styles.title} accessibilityRole="header">Renting in Dubai</Text>
          <Text style={styles.lead}>
            What to check, what it costs to move in, the papers you need and the questions to ask, before you rent your first place.
          </Text>

          <Notice kind="note" style={{ marginTop: 18 }}>{GUIDE_DISCLAIMER}</Notice>

          {GUIDE_SECTIONS.map((s, n) => (
            <StaggerItem key={s.id} entering={stagger(n)} style={styles.section}>
              <Text style={styles.sectionTitle} accessibilityRole="header">{s.title}</Text>
              {s.intro ? <Text style={styles.intro}>{s.intro}</Text> : null}
              <View style={styles.card}>
                {s.points.map((p, i) => (
                  <View key={i} style={[styles.point, i > 0 && styles.divider]}>
                    <View style={styles.dot} />
                    <Text style={styles.pointText}>{p}</Text>
                  </View>
                ))}
              </View>
            </StaggerItem>
          ))}

          <View style={styles.section}>
            <Text style={styles.sectionTitle} accessibilityRole="header">Where this comes from</Text>
            <View style={styles.card}>
              {GUIDE_SOURCES.map((src, i) => (
                <AnimatedPressable
                  key={src.url}
                  style={[styles.source, i > 0 && styles.divider]}
                  onPress={() => Linking.openURL(src.url)}
                  dimTo={0.55} scaleTo={1}
                  accessibilityRole="link"
                  accessibilityLabel={`${src.label}, opens in your browser`}
                >
                  <Text style={styles.sourceText}>{src.label}</Text>
                  <Icon name="chevron-right" size={14} color={colors.inkSoft} />
                </AnimatedPressable>
              ))}
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.sand },
    // A readable measure on wide screens: about 680 px, centred.
    column: { width: '100%', maxWidth: 680 + spacing.lg * 2, alignSelf: 'center', paddingHorizontal: spacing.lg },
    back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
    eyebrow: { fontFamily: 'HankenGrotesk_700Bold', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.6, color: colors.coral, marginTop: 20 },
    title: { fontFamily: 'SchibstedGrotesk_800ExtraBold', fontSize: 31, lineHeight: 36, letterSpacing: -0.8, color: colors.ink, marginTop: 4 },
    lead: { fontSize: 16, lineHeight: 24, color: colors.inkBody, marginTop: 8 },
    section: { marginTop: 30 },
    sectionTitle: { fontFamily: 'SchibstedGrotesk_800ExtraBold', fontSize: 19, lineHeight: 24, letterSpacing: -0.3, color: colors.ink, marginBottom: 8 },
    intro: { fontSize: 16, lineHeight: 24, color: colors.inkBody, marginBottom: 12 },
    card: { backgroundColor: colors.white, borderRadius: 22, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
    point: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
    divider: { borderTopWidth: 1, borderTopColor: colors.line },
    dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.coral, marginTop: 9 },
    pointText: { flex: 1, fontSize: 16, lineHeight: 24, color: colors.ink },
    source: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 16, paddingVertical: 10 },
    sourceText: { flex: 1, fontSize: 15, lineHeight: 21, color: colors.ink, textDecorationLine: 'underline' },
  });
}
