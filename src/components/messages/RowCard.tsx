import React, { useMemo } from 'react';
import { View, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/components/Text';
import Skeleton from '@/components/Skeleton';
import { useTheme } from '@/lib/ThemeContext';
import type { ColorTokens } from '@/theme/tokens';

// The white rounded card Notifications and Messages put their rows in (v2 look, 2026-11-30): radius 22,
// 1 px line, rows divided by 1 px lines (each row after the first draws the line above it).
export const ROW_CARD_RADIUS = 22;

export function RowCard({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return (
    <View style={[{ backgroundColor: colors.white, borderRadius: ROW_CARD_RADIUS, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' }, style]}>
      {children}
    </View>
  );
}

// One row's slice of a RowCard, for lists that draw rows one at a time (SectionList, FlatList). Every slice has
// the white fill and the side lines; the first also draws the top line and top corners, the last the bottom
// line and bottom corners. Stacked, the slices look exactly like one RowCard. Each slice clips its row (swipe
// actions, pressed states), as the whole card does. The 1 px divider between rows stays on the row itself.
export function RowCardItem({ first, last, children }: { first: boolean; last: boolean; children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        backgroundColor: colors.white,
        borderLeftWidth: 1,
        borderRightWidth: 1,
        borderTopWidth: first ? 1 : 0,
        borderBottomWidth: last ? 1 : 0,
        borderColor: colors.line,
        borderTopLeftRadius: first ? ROW_CARD_RADIUS : 0,
        borderTopRightRadius: first ? ROW_CARD_RADIUS : 0,
        borderBottomLeftRadius: last ? ROW_CARD_RADIUS : 0,
        borderBottomRightRadius: last ? ROW_CARD_RADIUS : 0,
        overflow: 'hidden',
      }}
    >
      {children}
    </View>
  );
}

// Small uppercase label above a card ("NEW", "EARLIER", "MESSAGE REQUESTS").
export function RowCardLabel({ children }: { children: string }) {
  const { colors } = useTheme();
  return (
    <Text
      accessibilityRole="header"
      style={{ fontFamily: 'HankenGrotesk_700Bold', fontSize: 13, letterSpacing: 0.6, textTransform: 'uppercase', color: colors.inkSoft, marginTop: 18, marginBottom: 10 }}
    >
      {children}
    </Text>
  );
}

// Loading: skeleton rows in the same card and row shape as the real ones.
export function RowCardSkeleton({ count = 6, avatar = 40, minHeight = 64 }: { count?: number; avatar?: number; minHeight?: number }) {
  const { colors } = useTheme();
  const s = useMemo(() => styles(colors), [colors]);
  return (
    <RowCard style={{ marginTop: 18 }}>
      {Array.from({ length: count }).map((_, i) => (
        <View key={i} style={[s.row, { minHeight }, i > 0 && s.divider]}>
          <Skeleton style={{ width: avatar, height: avatar, borderRadius: avatar / 2 }} />
          <View style={{ flex: 1, gap: 7 }}>
            <Skeleton style={{ height: 13, width: '62%' }} />
            <Skeleton style={{ height: 11, width: '30%' }} />
          </View>
        </View>
      ))}
    </RowCard>
  );
}

function styles(colors: ColorTokens) {
  return StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
    divider: { borderTopWidth: 1, borderTopColor: colors.line },
  });
}
