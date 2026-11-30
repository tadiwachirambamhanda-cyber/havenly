import React, { useMemo } from 'react';
import {
  View, StyleSheet, ScrollView, ActivityIndicator, Modal, Pressable, KeyboardAvoidingView, Platform, type StyleProp, type ViewStyle,
} from 'react-native';
import Animated, { SlideInDown } from 'react-native-reanimated';
import { SlidersHorizontalIcon } from './slidersIcon';
import { Text } from '@/components/Text';
import Icon, { type IconName } from '@/components/Icon';
import AnimatedPressable from '@/components/AnimatedPressable';
import { useTheme } from '@/lib/ThemeContext';
import { SHEET_IN } from '@/theme/motion';
import type { ColorTokens } from '@/theme/tokens';

// Small pieces the housing screens share, drawn from design/handoff/README.md (v2).

// Shapes from the handoff: cards radius 22, fields 16. Buttons are soft rectangles, never pills
// (design/handoff/README.md, "Buttons"): only avatars and round icon buttons are fully round.
export const CARD_RADIUS = 22;
export const FIELD_RADIUS = 16;
export const MAIN_RADIUS = 14;
export const SOFT_RADIUS = 12;

// Tags are one line of coloured text separated by " · ", not boxes.
export type TagKind = 'verified' | 'notVerified' | 'deal' | 'bills' | 'sample';
export type TagItem = TagKind | { label: string };

export function TagLine({ items, style, onVerifiedPress }: { items: (TagItem | false | null | undefined)[]; style?: StyleProp<ViewStyle>; onVerifiedPress?: () => void }) {
  const { colors } = useTheme();
  const list = items.filter(Boolean) as TagItem[];
  if (!list.length) return null;
  const piece = (item: TagItem) => {
    if (typeof item !== 'string') return <Text style={[tag.text, { color: colors.inkSoft, fontFamily: 'HankenGrotesk_600SemiBold' }]}>{item.label}</Text>;
    switch (item) {
      case 'verified': {
        const body = (
          <View style={tag.withIcon}>
            <Icon name="check" size={14} color={colors.ink} />
            <Text style={[tag.text, { color: colors.ink }, onVerifiedPress ? tag.link : null]}>Verified by Havenly</Text>
          </View>
        );
        return onVerifiedPress ? (
          <AnimatedPressable
            onPress={onVerifiedPress} dimTo={0.55} scaleTo={1} hitSlop={{ top: 14, bottom: 14, left: 4, right: 4 }}
            accessibilityRole="button" accessibilityLabel="Verified by Havenly. What does this mean?"
          >
            {body}
          </AnimatedPressable>
        ) : <View accessibilityLabel="Verified by Havenly">{body}</View>;
      }
      case 'notVerified': return <Text style={[tag.text, { color: colors.inkSoft, fontFamily: 'HankenGrotesk_600SemiBold' }]}>Not yet checked by Havenly</Text>;
      // Sun is only for money saving.
      case 'deal': return <Text style={[tag.text, { color: colors.dealText }]}>Student deal</Text>;
      // Mint is the friendly, people colour.
      case 'bills': return <Text style={[tag.text, { color: colors.mintText }]}>Bills included</Text>;
      // A made-up place shown so the app is not empty: always labelled, in ink so it reads as a notice.
      case 'sample': return <Text style={[tag.text, { color: colors.ink, fontFamily: 'HankenGrotesk_800ExtraBold' }]} accessibilityLabel="Sample listing, not a real place">Sample</Text>;
    }
  };
  return (
    <View style={[tag.line, style]}>
      {list.map((item, i) => (
        <React.Fragment key={typeof item === 'string' ? item : `l${i}`}>
          {i > 0 ? <Text style={[tag.text, { color: colors.inkSoft }]} importantForAccessibility="no" accessibilityElementsHidden> · </Text> : null}
          {piece(item)}
        </React.Fragment>
      ))}
    </View>
  );
}

const tag = StyleSheet.create({
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', rowGap: 2 },
  withIcon: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  text: { fontFamily: 'HankenGrotesk_700Bold', fontSize: 13, lineHeight: 18 },
  link: { textDecorationLine: 'underline' },
});

// A row of filters: plain words, the chosen one underlined in berry, a hairline under the whole row.
export function FilterRow({ children, style, scroll = true }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; scroll?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={[{ borderBottomWidth: 1, borderBottomColor: colors.line }, style]}>
      {scroll ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 22, paddingHorizontal: 20 }}>
          {children}
        </ScrollView>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 22, paddingHorizontal: 20 }}>{children}</View>
      )}
    </View>
  );
}

// One filter word. `chevron` says it opens choices; `open` turns the chevron up.
export function FilterTab({
  label, selected, onPress, chevron, open, accessibilityLabel, check,
}: { label: string; selected: boolean; onPress: () => void; chevron?: boolean; open?: boolean; accessibilityLabel?: string; check?: boolean }) {
  const { colors } = useTheme();
  const fg = selected || open ? colors.ink : colors.inkSoft;
  return (
    <AnimatedPressable
      onPress={onPress} dimTo={0.4} scaleTo={0.96}
      accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={chevron ? { selected, expanded: !!open } : { selected }}
      style={{ height: 44, minWidth: 44, justifyContent: 'center', flexDirection: 'row', alignItems: 'center', gap: 5 }}
    >
      {check && selected ? <Icon name="check" size={14} color={colors.ink} /> : null}
      <Text style={{ fontFamily: selected ? 'HankenGrotesk_700Bold' : 'HankenGrotesk_600SemiBold', fontSize: 14, color: fg }} numberOfLines={1}>{label}</Text>
      {chevron ? (
        <Icon name="chevron-right" size={12} color={fg} style={{ transform: [{ rotate: open ? '-90deg' : '90deg' }] }} />
      ) : null}
      {selected ? <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, backgroundColor: colors.coralFill }} /> : null}
    </AnimatedPressable>
  );
}

// A plain icon and count (like, comment): 44 px tall, no container. `on` is mint (liked).
export function IconCountButton({
  icon, label, on, onPress, accessibilityLabel, disabled,
}: { icon: IconName; label: string; on?: boolean; onPress?: () => void; accessibilityLabel?: string; disabled?: boolean }) {
  const { colors } = useTheme();
  const fg = on ? colors.mintText : colors.inkSoft;
  if (!onPress) {
    // Nothing to do (a comment count on the post's own page): a plain label.
    return (
      <View style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 }} accessibilityLabel={accessibilityLabel ?? label}>
        <Icon name={icon} size={19} color={fg} />
        <Text style={{ fontFamily: 'HankenGrotesk_700Bold', fontSize: 14, color: fg }}>{label}</Text>
      </View>
    );
  }
  return (
    <AnimatedPressable
      onPress={onPress} disabled={disabled} dimTo={0.55} scaleTo={0.94}
      accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={on === undefined ? undefined : { selected: on }}
      style={{ minHeight: 44, minWidth: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingRight: 6 }}
    >
      <Icon name={icon} size={19} color={fg} weight={on && icon === 'heart' ? 'fill' : undefined} />
      <Text style={{ fontFamily: 'HankenGrotesk_700Bold', fontSize: 14, color: fg }}>{label}</Text>
    </AnimatedPressable>
  );
}

// An error or a notice always has an icon and words, never colour alone.
export function Notice({ kind = 'error', children, style }: { kind?: 'error' | 'note'; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const isError = kind === 'error';
  return (
    <View
      accessibilityRole={isError ? 'alert' : undefined}
      style={[{
        flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 12, borderRadius: FIELD_RADIUS, borderWidth: 1,
        backgroundColor: isError ? colors.errorBg : colors.white, borderColor: isError ? colors.errorLine : colors.line,
      }, style]}
    >
      <Icon name={isError ? 'alert-circle' : 'info'} size={18} color={isError ? colors.errorText : colors.inkSoft} />
      <Text style={{ flex: 1, fontSize: 14, lineHeight: 19, color: isError ? colors.errorText : colors.ink }}>{children}</Text>
    </View>
  );
}

interface ButtonProps {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
  height?: number;
}

export function PrimaryButton({ label, onPress, disabled, loading, icon, style, height = 54 }: ButtonProps) {
  const { colors } = useTheme();
  const off = disabled || loading;
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!off }}
      disabled={off}
      onPress={onPress}
      dimTo={0.85}
      style={[{ height, minHeight: 44, borderRadius: MAIN_RADIUS, backgroundColor: off ? colors.inkSoft : colors.coralFill, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, paddingHorizontal: 20 }, style]}
    >
      {loading ? <ActivityIndicator color="#FFFFFF" /> : icon ? <Icon name={icon} size={18} color="#FFFFFF" /> : null}
      <Text style={{ fontFamily: 'HankenGrotesk_800ExtraBold', fontSize: 16, color: '#FFFFFF' }}>{label}</Text>
    </AnimatedPressable>
  );
}

// A secondary filled button, only where a text button is not enough: tinted berry, 12 px radius.
export function SecondaryButton({ label, onPress, disabled, loading, icon, style, height = 48 }: ButtonProps) {
  const { colors } = useTheme();
  const off = disabled || loading;
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!off }}
      disabled={off}
      onPress={onPress}
      style={[{ height, minHeight: 44, borderRadius: SOFT_RADIUS, backgroundColor: colors.coralSoft, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, paddingHorizontal: 18, opacity: off ? 0.6 : 1 }, style]}
    >
      {loading ? <ActivityIndicator color={colors.coral} /> : icon ? <Icon name={icon} size={16} color={colors.coral} /> : null}
      <Text style={{ fontFamily: 'HankenGrotesk_700Bold', fontSize: 15, color: colors.coral, textAlign: 'center' }}>{label}</Text>
    </AnimatedPressable>
  );
}

// A berry, underlined text button with a 44 px target, for secondary actions ("Ask about JLT").
export function TextButton({ label, onPress, icon, color, style, disabled, accessibilityLabel }: { label: string; onPress: () => void; icon?: IconName; color?: string; style?: StyleProp<ViewStyle>; disabled?: boolean; accessibilityLabel?: string }) {
  const { colors } = useTheme();
  const tint = disabled ? colors.inkSoft : color ?? colors.coral;
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={disabled ? { disabled } : undefined}
      disabled={disabled}
      onPress={onPress}
      dimTo={0.55}
      style={[{ minHeight: 44, minWidth: 44, flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' }, style]}
    >
      {icon ? <Icon name={icon} size={16} color={tint} /> : null}
      <Text style={{ fontFamily: 'HankenGrotesk_700Bold', fontSize: 14, color: tint, textDecorationLine: 'underline' }}>{label}</Text>
    </AnimatedPressable>
  );
}

// Full-width message for an empty, error or unavailable state with one or two actions.
export function StateBlock({
  icon, title, body, kind = 'note', primary, secondary,
}: {
  icon: IconName; title: string; body: string; kind?: 'error' | 'note';
  primary?: { label: string; onPress: () => void }; secondary?: { label: string; onPress: () => void };
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => stateStyles(colors), [colors]);
  return (
    <View style={styles.wrap} accessibilityRole={kind === 'error' ? 'alert' : undefined}>
      <View style={styles.iconWrap}>
        <Icon name={icon} size={20} color={kind === 'error' ? colors.errorText : colors.inkSoft} />
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.body}>{body}</Text>
      <View style={{ gap: 10, alignSelf: 'stretch', alignItems: 'center' }}>
        {primary ? <PrimaryButton label={primary.label} onPress={primary.onPress} /> : null}
        {secondary ? <TextButton label={secondary.label} onPress={secondary.onPress} style={{ alignSelf: 'center' }} /> : null}
      </View>
    </View>
  );
}

function stateStyles(colors: ColorTokens) {
  return StyleSheet.create({
    wrap: { alignItems: 'center', gap: 12, paddingHorizontal: 24, paddingVertical: 36 },
    iconWrap: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.coralSoft, alignItems: 'center', justifyContent: 'center' },
    title: { fontFamily: 'SchibstedGrotesk_800ExtraBold', fontSize: 20, lineHeight: 25, letterSpacing: -0.4, color: colors.ink, textAlign: 'center' },
    body: { fontSize: 14, lineHeight: 20, color: colors.inkBody, textAlign: 'center' },
  });
}

// The grabber and close button at the top of a sheet.
export function SheetHeader({ title, onClose }: { title: string; onClose: () => void }) {
  const { colors } = useTheme();
  return (
    <View>
      <View style={{ alignItems: 'center', paddingTop: 8 }}>
        <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: colors.fieldLine }} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 8 }}>
        <Text style={{ fontFamily: 'SchibstedGrotesk_800ExtraBold', fontSize: 24, letterSpacing: -0.5, color: colors.ink, flex: 1 }}>{title}</Text>
        <AnimatedPressable
          accessibilityRole="button" accessibilityLabel="Close" onPress={onClose}
          scaleTo={0.92}
          style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.tintBg, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="x" size={18} color={colors.ink} />
        </AnimatedPressable>
      </View>
    </View>
  );
}

// ----- The one search bar on Housing (owner decision 2026-11-30, "One search bar") -----

export const SEARCH_BAR_HEIGHT = 64;
export const SEARCH_BAR_RADIUS = 18;

// The search bar (two lines that sum up the search) and the square filter button with a count badge.
// Both open the one filter sheet. The bar grows if a line wraps, so nothing is cut off at 390 px.
export function SearchBarRow({
  title, detail, count, accessibilityLabel, filterAccessibilityLabel, onPressBar, onPressFilters, style,
}: {
  title: string; detail: string; count: number; accessibilityLabel: string; filterAccessibilityLabel: string;
  onPressBar: () => void; onPressFilters: () => void; style?: StyleProp<ViewStyle>;
}) {
  const { colors, scheme } = useTheme();
  const dark = scheme === 'dark';
  // A subtle shadow in light; in dark a hairline edge does the same job.
  const surface: ViewStyle = {
    backgroundColor: colors.white, borderRadius: SEARCH_BAR_RADIUS, borderWidth: dark ? 1 : 0, borderColor: colors.line,
    shadowColor: colors.ink, shadowOpacity: dark ? 0 : 0.08, shadowRadius: 14, shadowOffset: { width: 0, height: 4 }, elevation: dark ? 0 : 2,
  };
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'stretch', gap: 10, marginHorizontal: 20 }, style]}>
      <AnimatedPressable
        onPress={onPressBar} scaleTo={0.99} dimTo={0.85}
        accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityHint="Opens search and filters"
        style={[surface, { flex: 1, minHeight: SEARCH_BAR_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 }]}
      >
        <Icon name="search" size={20} color={colors.ink} />
        <View style={{ flex: 1, gap: 1 }}>
          <Text style={{ fontFamily: 'HankenGrotesk_700Bold', fontSize: 16, lineHeight: 21, color: colors.ink }}>{title}</Text>
          <Text style={{ fontFamily: 'HankenGrotesk_500Medium', fontSize: 13, lineHeight: 18, color: colors.inkSoft }}>{detail}</Text>
        </View>
      </AnimatedPressable>
      <AnimatedPressable
        onPress={onPressFilters} scaleTo={0.96} dimTo={0.85}
        accessibilityRole="button" accessibilityLabel={filterAccessibilityLabel}
        style={[surface, { width: SEARCH_BAR_HEIGHT, minHeight: SEARCH_BAR_HEIGHT, alignItems: 'center', justifyContent: 'center' }]}
      >
        <SlidersHorizontalIcon size={22} color={colors.ink} weight="bold" />
        {count > 0 ? (
          <View
            importantForAccessibility="no" accessibilityElementsHidden
            style={{
              position: 'absolute', top: 8, right: 8, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5,
              backgroundColor: colors.coralFill, alignItems: 'center', justifyContent: 'center',
            }}
          >
            <Text style={{ fontFamily: 'HankenGrotesk_800ExtraBold', fontSize: 12, lineHeight: 16, color: '#FFFFFF' }}>{count}</Text>
          </View>
        ) : null}
      </AnimatedPressable>
    </View>
  );
}

// A bottom sheet over the dimmed screen: grabber, title and close, a scrolling body and a fixed footer.
// Closes on the X, a tap on the dim area, and Android back / Escape on the web (onRequestClose).
export function BottomSheet({
  visible, title, onClose, children, footer,
}: { visible: boolean; title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <View style={{ flex: 1, justifyContent: 'flex-end' }}>
          <Pressable
            style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.4)' }]}
            // A tap on the dim area closes; keyboard and screen-reader users have the labelled X.
            onPress={onClose} accessible={false} focusable={false} importantForAccessibility="no"
          />
          <Animated.View
            entering={SlideInDown.duration(SHEET_IN.duration).easing(SHEET_IN.easing)}
            accessibilityViewIsModal
            style={{
              maxHeight: '90%', width: '100%', maxWidth: 640, alignSelf: 'center',
              backgroundColor: colors.sand, borderTopLeftRadius: CARD_RADIUS, borderTopRightRadius: CARD_RADIUS, overflow: 'hidden',
            }}
          >
            <SheetHeader title={title} onClose={onClose} />
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 16 }}>
              {children}
            </ScrollView>
            {footer ? (
              <View style={{ borderTopWidth: 1, borderTopColor: colors.line, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 28 }}>{footer}</View>
            ) : null}
          </Animated.View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
