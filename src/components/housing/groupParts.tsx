import React, { useMemo } from 'react';
import { View, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '@/components/Text';
import Icon from '@/components/Icon';
import BackButton from '@/components/BackButton';
import PhotoPlaceholder from '@/components/PhotoPlaceholder';
import { formatAed } from '@/lib/housing';
import { useTheme } from '@/lib/ThemeContext';
import { spacing } from '@/theme/tokens';
import type { ColorTokens } from '@/theme/tokens';
import type { Residence } from '@/types';
import { barPriceNote, priceInfo } from './listingModel';
import { groupStepA11y, type GroupStep } from './groupSteps';

// Pieces the group enquiry screens share, in the look of the enquiry form and the Enquiry sent page
// (design/handoff/README.md, "Enquiry (2026-11-30)").

// A header with the round back button, the title in the middle and a spacer so it stays centred.
export function BackHeader({ title }: { title: string }) {
  const { colors } = useTheme();
  const s = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.header, { paddingTop: insets.top + 8 }]}>
      <BackButton style={s.back}><Icon name="arrow-left" size={17} color={colors.ink} /></BackButton>
      <Text style={s.headerTitle} numberOfLines={1} accessibilityRole="header">{title}</Text>
      <View style={s.headerSpacer} />
    </View>
  );
}

// "AED 9,000 a month for the home · bills extra", or "Price on request".
export function priceLineOf(home: Residence): string {
  const price = priceInfo(home).now;
  return price != null ? `${formatAed(price)} ${barPriceNote(home)}` : 'Price on request';
}

// The place at the top of the form: a 56 px photo, the name and the price line.
export function PlaceSummary({ home, name, loading, style }: { home: Residence | null; name?: string; loading?: boolean; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const s = useMemo(() => createStyles(colors), [colors]);
  const photo = home?.photo_urls?.[0];
  const title = home?.name ?? name ?? (loading ? 'Loading…' : 'This home');
  const priceLine = home ? priceLineOf(home) : null;
  return (
    <View style={[s.place, style]} accessible accessibilityLabel={priceLine ? `${title}. ${priceLine}` : title}>
      {photo ? (
        <Image source={{ uri: photo }} style={s.thumb} contentFit="cover" accessible={false} />
      ) : (
        <PhotoPlaceholder icon="home" style={s.thumb} />
      )}
      <View style={{ flex: 1 }}>
        <Text style={s.placeName} numberOfLines={2}>{title}</Text>
        {priceLine ? <Text style={s.placePrice} numberOfLines={2}>{priceLine}</Text> : null}
        {home?.area ? <Text style={s.placePrice} numberOfLines={1}>{home.area}</Text> : null}
      </View>
    </View>
  );
}

// Each person's share in the mint the rent split uses; a plain hint while there is no split yet.
export function ShareLine({ text, mint }: { text: string; mint: boolean }) {
  const { colors } = useTheme();
  const s = useMemo(() => createStyles(colors), [colors]);
  if (!mint) return <Text style={s.shareHint}>{text}</Text>;
  return (
    <View style={s.share}>
      <Icon name="users" size={18} color={colors.mintText} />
      <Text style={s.shareText}>{text}</Text>
    </View>
  );
}

// The group code, large, in a dashed box.
export function CodeBox({ code, children }: { code: string; children?: React.ReactNode }) {
  const { colors } = useTheme();
  const s = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={s.codeBox}>
      <Text style={s.smallLabel}>Invite code</Text>
      <Text
        style={s.code}
        selectable
        accessibilityLabel={`Invite code ${code.split('').join(' ')}`}
      >
        {code}
      </Text>
      {children}
    </View>
  );
}

// The Sent page's three-step timeline, still: a mint tick for done, a berry number for next, a quiet number for later.
export function GroupStepList({ steps }: { steps: GroupStep[] }) {
  const { colors } = useTheme();
  const s = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={s.steps}>
      {steps.map((step, i) => (
        <View key={step.title} style={s.step} accessible accessibilityLabel={groupStepA11y(step, i, steps.length)}>
          {step.state === 'done' ? (
            <View style={[s.dot, { backgroundColor: colors.mintFill }]}><Icon name="check" size={13} color={colors.mintOn} /></View>
          ) : (
            <View style={[s.dot, { backgroundColor: step.state === 'next' ? colors.coralSoft : colors.tintBg }]}>
              <Text style={[s.dotText, { color: step.state === 'next' ? colors.coral : colors.inkSoft }]}>{i + 1}</Text>
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Text style={s.stepTitle}>{step.title}</Text>
            {step.detail ? <Text style={s.stepDetail}>{step.detail}</Text> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

// A small uppercase label over a section or a field.
export function SmallLabel({ children, style }: { children: string; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const s = useMemo(() => createStyles(colors), [colors]);
  return <View style={style}><Text style={s.smallLabel}>{children}</Text></View>;
}

export function groupStyles(colors: ColorTokens) {
  return createStyles(colors);
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: spacing.lg, paddingBottom: 6 },
    back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
    headerTitle: { flex: 1, textAlign: 'center', fontFamily: 'HankenGrotesk_700Bold', fontSize: 16, color: colors.ink },
    headerSpacer: { width: 44 },
    place: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    thumb: { width: 56, height: 56, borderRadius: 14 },
    placeName: { fontFamily: 'SchibstedGrotesk_800ExtraBold', fontSize: 16, lineHeight: 21, letterSpacing: -0.2, color: colors.ink },
    placePrice: { fontSize: 13, lineHeight: 18, color: colors.inkSoft, marginTop: 2 },
    share: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.mintBg, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12 },
    shareText: { flex: 1, fontFamily: 'HankenGrotesk_700Bold', fontSize: 15, lineHeight: 21, color: colors.mintText, fontVariant: ['tabular-nums'] },
    shareHint: { fontSize: 14, lineHeight: 20, color: colors.inkSoft },
    codeBox: {
      alignItems: 'center', gap: 6, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.fieldLine, borderRadius: 22,
      backgroundColor: colors.white, paddingVertical: 16, paddingHorizontal: 14,
    },
    code: { fontFamily: 'SchibstedGrotesk_800ExtraBold', fontSize: 36, lineHeight: 44, letterSpacing: 8, color: colors.ink, paddingLeft: 8 },
    smallLabel: { fontFamily: 'HankenGrotesk_700Bold', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.6, color: colors.inkSoft },
    steps: { gap: 16 },
    step: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
    dot: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: -1 },
    dotText: { fontFamily: 'HankenGrotesk_800ExtraBold', fontSize: 12 },
    stepTitle: { fontFamily: 'HankenGrotesk_700Bold', fontSize: 15, lineHeight: 21, color: colors.ink },
    stepDetail: { fontSize: 14, lineHeight: 19, color: colors.inkSoft, marginTop: 1 },
  });
}
