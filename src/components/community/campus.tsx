import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Text } from '@/components/Text';
import Skeleton from '@/components/Skeleton';
import { useTheme } from '@/lib/ThemeContext';
import { lightColors } from '@/theme/tokens';
import { BOLD, GUTTER } from './ui';

// The "campus card" look (design/handoff/CommunityPremium.dc.html, Option 1): a berry gradient from the
// accent fill to a deeper berry, used by the Community home card and a community's header.
export const DEEP_BERRY = '#8E1438';

export function BerryGradient({ style, children }: { style?: StyleProp<ViewStyle>; children?: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    // 150 degrees, top left to bottom right, as in the design.
    <LinearGradient colors={[colors.coralFill, DEEP_BERRY]} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} style={style}>
      {children}
    </LinearGradient>
  );
}

// Warm, fixed colours for the initials circles: they always sit on the berry gradient, in both themes, so they
// take the light values (a peach that has no token, mint fill and sun text).
const FACE_PEACH = '#F59E7B';
const FACE_COLOURS = [FACE_PEACH, lightColors.mintFill, lightColors.dealText];

function initial(name: string): string {
  return ([...name.trim()][0] ?? '').toUpperCase();
}

// Up to 3 member initials, overlapping, with a "+" when the community has more members than faces shown.
// Decorative: the stats line next to it says the numbers, so screen readers skip the circles.
export function FaceStack({ names, more, size = 26 }: { names: string[]; more: boolean; size?: number }) {
  if (!names.length) return null;
  const circle = (key: string, bg: string, label: string, first: boolean) => (
    <View
      key={key}
      style={{
        width: size, height: size, borderRadius: size / 2, borderWidth: 2, borderColor: '#FFFFFF', backgroundColor: bg,
        alignItems: 'center', justifyContent: 'center', marginLeft: first ? 0 : -8,
      }}
    >
      <Text style={{ fontFamily: BOLD, fontSize: Math.round(size * 0.42), color: '#FFFFFF' }} allowFontScaling={false}>{label}</Text>
    </View>
  );
  return (
    <View style={{ flexDirection: 'row' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {names.map((n, i) => circle(`${i}-${n}`, FACE_COLOURS[i % FACE_COLOURS.length], initial(n), i === 0))}
      {more ? circle('more', lightColors.ink, '+', false) : null}
    </View>
  );
}

// Loading the campus card in its own shape, so the page does not jump.
export function CampusCardSkeleton() {
  const { colors } = useTheme();
  return (
    <View accessibilityLabel="Loading your university" style={{ marginHorizontal: GUTTER, borderRadius: 24, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white, padding: 18, gap: 14 }}>
      <Skeleton style={{ height: 12, width: 110 }} />
      <Skeleton style={{ height: 24, width: '75%' }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Skeleton style={{ width: 70, height: 26, borderRadius: 13 }} />
        <Skeleton style={{ height: 13, width: '45%' }} />
      </View>
    </View>
  );
}
