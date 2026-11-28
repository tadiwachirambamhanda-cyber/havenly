import React, { useMemo } from 'react';
import { View, StyleSheet, type StyleProp, type ViewStyle, type TextStyle } from 'react-native';
import { Image } from 'expo-image';
import { Text, TextInput } from '@/components/Text';
import Icon, { type IconName } from '@/components/Icon';
import BackButton from '@/components/BackButton';
import Skeleton from '@/components/Skeleton';
import AnimatedPressable from '@/components/AnimatedPressable';
import InitialsAvatar from '@/components/InitialsAvatar';
import { useTheme } from '@/lib/ThemeContext';
import { FilterTab } from '@/components/housing/parts';
import type { ColorTokens } from '@/theme/tokens';

// Small pieces the Community screens share (design/handoff/README.md: pills, cards radius 22, 20 px gutters).

export const CONTENT_MAX = 720;
export const GUTTER = 20;
export const TITLE_FONT = 'SchibstedGrotesk_800ExtraBold';
export const BOLD = 'HankenGrotesk_700Bold';

// Keeps a screen readable on a wide window: centred, at most 720 px, no sideways scroll.
export function Content({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ width: '100%', maxWidth: CONTENT_MAX, alignSelf: 'center' }, style]}>{children}</View>;
}

export function ScreenTop({ title, sub, right, back = true }: { title: string; sub?: string; right?: React.ReactNode; back?: boolean }) {
  const { colors } = useTheme();
  const s = useMemo(() => topStyles(colors), [colors]);
  return (
    <View style={s.row}>
      {back ? <BackButton style={s.back}><Icon name="arrow-left" size={17} color={colors.ink} /></BackButton> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.title} accessibilityRole="header" numberOfLines={2}>{title}</Text>
        {sub ? <Text style={s.sub}>{sub}</Text> : null}
      </View>
      {right}
    </View>
  );
}

function topStyles(colors: ColorTokens) {
  return StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: GUTTER, paddingBottom: 14 },
    back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
    title: { fontFamily: TITLE_FONT, fontSize: 27, letterSpacing: -0.6, color: colors.ink },
    sub: { fontSize: 14, color: colors.inkSoft, marginTop: 2 },
  });
}

export function SectionLabel({ children, style }: { children: string; style?: StyleProp<TextStyle> }) {
  const { colors } = useTheme();
  return (
    <Text style={[{ fontFamily: BOLD, fontSize: 13, letterSpacing: 0.6, textTransform: 'uppercase', color: colors.inkSoft, paddingHorizontal: GUTTER, marginTop: 22, marginBottom: 10 }, style]} accessibilityRole="header">
      {children}
    </Text>
  );
}

type Tone = 'plain' | 'soft' | 'mint' | 'mintFill' | 'ink' | 'berry' | 'sun' | 'onBerry';

// One button or label in the v2 button language (design/handoff/README.md, "Buttons"):
// - with an action, `plain` is a berry underlined text button (a secondary action);
// - with an action, any other tone is a filled soft rectangle (14 px radius for berry, the main action; 12 px otherwise);
// - with no action it is a coloured text label, no box.
// Never a full pill. Every tap target is at least 44 px.
export function Pill({
  label, icon, tone = 'plain', onPress, accessibilityLabel, selected, disabled, style, height = 44,
}: {
  label: string; icon?: IconName; tone?: Tone; onPress?: () => void; accessibilityLabel?: string; selected?: boolean;
  disabled?: boolean; style?: StyleProp<ViewStyle>; height?: number;
}) {
  const { colors } = useTheme();
  const look: Record<Tone, { bg: string; fg: string }> = {
    plain: { bg: 'transparent', fg: colors.coral },
    soft: { bg: colors.coralSoft, fg: colors.coral },
    mint: { bg: colors.mintBg, fg: colors.mintText },
    mintFill: { bg: colors.mintFill, fg: colors.mintOn },
    ink: { bg: colors.ink, fg: colors.sand },
    berry: { bg: colors.coralFill, fg: '#FFFFFF' },
    sun: { bg: colors.dealText, fg: colors.dealBg },
    // A white button on a berry block (Join on a community header): same in both themes.
    onBerry: { bg: '#FFFFFF', fg: '#A01740' },
  };
  const l = look[tone];
  const textOnly = tone === 'plain';
  const fg = !onPress && textOnly ? colors.ink : l.fg;
  const body = (
    <>
      {icon ? <Icon name={icon} size={16} color={fg} weight={tone === 'mint' && icon === 'heart' ? 'fill' : undefined} /> : null}
      <Text style={{ fontFamily: BOLD, fontSize: 14, color: fg, textDecorationLine: textOnly && onPress ? 'underline' : 'none' }} numberOfLines={1}>{label}</Text>
    </>
  );
  if (!onPress) {
    // A label: coloured text, no box.
    return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 6 }, style]}>{body}</View>;
  }
  const boxStyle: StyleProp<ViewStyle> = textOnly
    ? [{ minHeight: 44, minWidth: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, opacity: disabled ? 0.55 : 1 }, style]
    : [{
      height: Math.max(44, height), minWidth: 44, paddingHorizontal: 16, borderRadius: tone === 'berry' ? 14 : 12,
      backgroundColor: l.bg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, opacity: disabled ? 0.55 : 1,
    }, style];
  return (
    <AnimatedPressable
      style={boxStyle} onPress={onPress} disabled={disabled} dimTo={textOnly ? 0.55 : 0.85}
      accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={selected === undefined ? { disabled } : { selected, disabled }}
    >
      {body}
    </AnimatedPressable>
  );
}

export function Avatar({ name, url, size = 40 }: { name: string | null | undefined; url?: string | null; size?: number }) {
  const style = { width: size, height: size, borderRadius: size / 2 };
  if (url) return <Image source={{ uri: url }} style={style} contentFit="cover" transition={200} accessibilityIgnoresInvertColors />;
  return <InitialsAvatar name={name} style={style} />;
}

// Loading posts in the shape of a PostCard (avatar, name and meta, three lines of text, the like and
// comment row), so the list does not jump when the posts arrive.
export function PostSkeletons({ count = 3 }: { count?: number }) {
  const { colors } = useTheme();
  const card = { backgroundColor: colors.white, borderRadius: 22, borderWidth: 1, borderColor: colors.line, padding: 16, marginHorizontal: GUTTER, marginBottom: 12 };
  return (
    <View accessibilityLabel="Loading posts">
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={card}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}>
            <Skeleton style={{ width: 40, height: 40, borderRadius: 20 }} />
            <View style={{ flex: 1, gap: 6 }}>
              <Skeleton style={{ height: 14, width: '40%' }} />
              <Skeleton style={{ height: 12, width: '55%' }} />
            </View>
          </View>
          <View style={{ gap: 7, marginTop: 14 }}>
            <Skeleton style={{ height: 16, width: '95%' }} />
            <Skeleton style={{ height: 16, width: '88%' }} />
            <Skeleton style={{ height: 16, width: '60%' }} />
          </View>
          <View style={{ flexDirection: 'row', gap: 18, marginTop: 6, height: 44, alignItems: 'center' }}>
            <Skeleton style={{ height: 16, width: 44 }} />
            <Skeleton style={{ height: 16, width: 96 }} />
          </View>
        </View>
      ))}
    </View>
  );
}

// Loading "My communities" in the shape of its cards: a row of 168 px cards.
export function CommunityCardSkeletons() {
  const { colors } = useTheme();
  return (
    <View accessibilityLabel="Loading your communities" style={{ flexDirection: 'row', gap: 10, paddingHorizontal: GUTTER, overflow: 'hidden' }}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={{ width: 168, minHeight: 132, borderRadius: 22, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white, padding: 14, gap: 8 }}>
          <Skeleton style={{ width: 40, height: 40, borderRadius: 13 }} />
          <Skeleton style={{ height: 15, width: '80%' }} />
          <Skeleton style={{ height: 12, width: '55%' }} />
        </View>
      ))}
    </View>
  );
}

export function CardSkeletons({ count = 3, height = 150 }: { count?: number; height?: number }) {
  return (
    <View accessibilityLabel="Loading" style={{ paddingHorizontal: GUTTER, gap: 12 }}>
      {Array.from({ length: count }, (_, i) => <Skeleton key={i} style={{ height, borderRadius: 22 }} />)}
    </View>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return (
    <View style={[{ backgroundColor: colors.white, borderRadius: 22, borderWidth: 1, borderColor: colors.line, padding: 16, marginHorizontal: GUTTER }, style]}>
      {children}
    </View>
  );
}

export function Field({
  label, value, onChangeText, placeholder, multiline, maxLength, keyboardType, autoCapitalize,
}: {
  label: string; value: string; onChangeText: (t: string) => void; placeholder?: string; multiline?: boolean; maxLength?: number;
  keyboardType?: 'default' | 'numbers-and-punctuation'; autoCapitalize?: 'none' | 'sentences';
}) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontFamily: BOLD, fontSize: 14, color: colors.ink }}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.inkSoft}
        multiline={multiline}
        maxLength={maxLength}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        accessibilityLabel={label}
        style={{
          minHeight: multiline ? 96 : 48, borderRadius: 12, borderWidth: 1, borderColor: colors.fieldLine, backgroundColor: colors.white,
          paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: colors.ink, textAlignVertical: multiline ? 'top' : 'center',
        }}
      />
    </View>
  );
}

// One choice in a row of choices: a plain word, the chosen one underlined in berry (the filter style).
export function ChoiceChip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return <FilterTab label={label} selected={on} onPress={onPress} />;
}
