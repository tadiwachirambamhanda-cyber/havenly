import React, { useMemo } from 'react';
import { View, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/components/Text';
import Icon, { type IconName } from '@/components/Icon';
import AnimatedPressable from '@/components/AnimatedPressable';
import { useTheme } from '@/lib/ThemeContext';
import type { ColorTokens } from '@/theme/tokens';
import { BOLD, GUTTER } from './ui';

// The calm list rows Community and Profile share (design/handoff/CommunityPremium.dc.html and ProfilePremium.dc.html,
// Option 1): 54 px, a small coloured icon, the label in Hanken 700 15 px, a soft count on the right where we know it,
// an optional berry dot, a chevron, and 1 px line dividers. No coloured tiles.
export interface ListRowProps {
  label: string;
  onPress: () => void;
  icon?: IconName;
  iconColor?: string;
  // A small initials square instead of an icon (a community).
  badge?: string;
  count?: string | null;
  // A berry dot for something new (an unread reply).
  dot?: boolean;
  // For a row that opens in place: the chevron turns down while open.
  open?: boolean;
  // Account rows: no icon, a plain label, and no chevron for actions that only ask to confirm.
  chevron?: boolean;
  // Account rows are a little lighter (Hanken 600); Delete account is in the error colour.
  tone?: 'normal' | 'quiet' | 'danger';
  a11y?: string;
  hint?: string;
  disabled?: boolean;
  right?: React.ReactNode;
}

export function ListRow(o: ListRowProps) {
  const { colors } = useTheme();
  const s = useMemo(() => styles(colors), [colors]);
  const label = o.a11y ?? [o.label, o.count, o.dot ? 'new' : null].filter(Boolean).join(', ');
  return (
    <AnimatedPressable
      onPress={o.onPress} dimTo={0.55} scaleTo={0.99} style={s.row} disabled={o.disabled}
      accessibilityRole="button" accessibilityLabel={label} accessibilityHint={o.hint}
      accessibilityState={o.open === undefined ? { disabled: !!o.disabled } : { expanded: o.open, disabled: !!o.disabled }}
    >
      {o.badge ? (
        <View style={s.badge}><Text style={s.badgeText} allowFontScaling={false}>{o.badge}</Text></View>
      ) : o.icon ? <Icon name={o.icon} size={20} color={o.iconColor ?? colors.ink} /> : null}
      <Text style={[s.label, o.tone && o.tone !== 'normal' && s.quiet, o.tone === 'danger' && s.danger]} numberOfLines={1}>{o.label}</Text>
      {o.count ? <Text style={s.count} numberOfLines={1}>{o.count}</Text> : null}
      {o.dot ? <View style={s.dot} /> : null}
      {o.right}
      {o.chevron === false ? null : (
        <Icon name="chevron-right" size={16} color={colors.inkSoft} style={o.open ? { transform: [{ rotate: '90deg' }] } : undefined} />
      )}
    </AnimatedPressable>
  );
}

// A group of rows: the rows draw the line above each one, the group draws the last line under them.
export function ListGroup({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return <View style={[{ marginHorizontal: GUTTER, borderBottomWidth: 1, borderBottomColor: colors.line }, style]}>{children}</View>;
}

function styles(colors: ColorTokens) {
  return StyleSheet.create({
    row: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, borderTopColor: colors.line, paddingVertical: 6 },
    badge: { width: 28, height: 28, borderRadius: 9, backgroundColor: colors.coralSoft, alignItems: 'center', justifyContent: 'center' },
    badgeText: { fontFamily: BOLD, fontSize: 12, lineHeight: 16, color: colors.coral },
    label: { flex: 1, fontFamily: BOLD, fontSize: 15, color: colors.ink },
    quiet: { fontFamily: 'HankenGrotesk_600SemiBold' },
    danger: { color: colors.errorText },
    count: { fontFamily: 'HankenGrotesk_600SemiBold', fontSize: 13, color: colors.inkSoft, maxWidth: '40%' },
    dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.coralFill },
  });
}
