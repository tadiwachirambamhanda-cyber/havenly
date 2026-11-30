import React from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { Text } from '@/components/Text';
import { useTheme } from '@/lib/ThemeContext';
import { TITLE_FONT } from './ui';

// A brand's logo, or its first letter on the sun colour when it has none. Decorative: the brand name is
// always written next to it. `onSun` gives the letter a white square, for use on the sun header itself.
export function BrandMark({ name, logoUrl, size = 48, onSun }: { name: string; logoUrl?: string | null; size?: number; onSun?: boolean }) {
  const { colors } = useTheme();
  const box = { width: size, height: size, borderRadius: 14 };
  if (logoUrl) {
    return (
      <Image
        source={{ uri: logoUrl }} style={[box, { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line }]}
        contentFit="cover" accessible={false} accessibilityElementsHidden importantForAccessibility="no"
      />
    );
  }
  const letter = ([...name.trim()][0] ?? '?').toUpperCase();
  return (
    <View style={[box, { backgroundColor: onSun ? colors.white : colors.dealBg, alignItems: 'center', justifyContent: 'center' }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Text style={{ fontFamily: TITLE_FONT, fontSize: Math.round(size * 0.42), color: colors.dealText }} allowFontScaling={false}>{letter}</Text>
    </View>
  );
}
