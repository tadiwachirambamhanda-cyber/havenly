import React, { useMemo } from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { Text } from '@/components/Text';
import AnimatedPressable from '@/components/AnimatedPressable';
import ScreenHeader, { rowCardStyles } from '@/components/ScreenHeader';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Icon, { type IconName } from '@/components/Icon';
import { useAuth } from '@/lib/AuthContext';
import { useTheme } from '@/lib/ThemeContext';
import type { ThemeMode } from '@/lib/ThemeContext';
import { haptics } from '@/lib/haptics';
import type { ColorTokens } from '@/theme/tokens';
import type { RootStackParamList } from '@/navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const MODE_OPTIONS: { key: ThemeMode; label: string; icon: IconName }[] = [
  { key: 'system', label: 'System', icon: 'smartphone' },
  { key: 'light', label: 'Light', icon: 'sun' },
  { key: 'dark', label: 'Dark', icon: 'moon' },
];

export default function SettingsScreen() {
  const navigation = useNavigation<Nav>();
  const { profile, session } = useAuth();
  const email = session?.user.email;
  const { colors, mode, setMode } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const row = (label: string, onPress: () => void, first: boolean) => (
    <AnimatedPressable key={label} style={[styles.row, !first && styles.rowDivider]} onPress={onPress} dimTo={0.55} scaleTo={1} accessibilityRole="button" accessibilityLabel={label}>
      <Text style={styles.rowText}>{label}</Text>
      <Icon name="chevron-right" size={16} color={colors.inkSoft} />
    </AnimatedPressable>
  );

  return (
    <View style={styles.container}>
      <ScreenHeader title="Settings" />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <Text style={[styles.sectionLabel, { marginTop: 8 }]}>Appearance</Text>
      {/* A choice of one: radio rows with a check on the chosen one (no pill segment; design/handoff "Buttons"). */}
      <View style={styles.card} accessibilityRole="radiogroup" accessibilityLabel="Appearance">
        {MODE_OPTIONS.map((opt, i) => {
          const isSelected = mode === opt.key;
          return (
            <AnimatedPressable
              key={opt.key}
              style={[styles.row, i > 0 && styles.rowDivider]}
              dimTo={0.55} scaleTo={1}
              onPress={() => { haptics.tap(); setMode(opt.key); }}
              accessibilityRole="radio"
              accessibilityState={{ checked: isSelected }}
              accessibilityLabel={`${opt.label} appearance`}
            >
              <Icon name={opt.icon} size={18} color={isSelected ? colors.ink : colors.inkSoft} />
              <Text style={[styles.rowText, !isSelected && styles.rowTextOff]}>{opt.label}</Text>
              {isSelected ? <Icon name="check" size={18} color={colors.coral} /> : <View style={{ width: 18 }} />}
            </AnimatedPressable>
          );
        })}
      </View>

      {email ? (
        <>
          {/* Moved here from Profile (design/handoff/ProfilePremium.dc.html). Read-only. */}
          <Text style={styles.sectionLabel}>Account</Text>
          <View style={styles.card}>
            <View style={styles.row} accessible accessibilityLabel={`Email, ${email}`}>
              <Text style={styles.emailLabel}>Email</Text>
              <Text style={styles.emailValue} numberOfLines={1}>{email}</Text>
            </View>
          </View>
        </>
      ) : null}

      {/* Grouped under short headings rather than one flat list of up to
          ten rows, so each group is a quick scan (Miller's Law). */}
      <Text style={styles.sectionLabel}>Privacy & safety</Text>
      <View style={styles.card}>
        {row('Blocked accounts', () => navigation.navigate('BlockedUsers'), true)}
      </View>

      <Text style={styles.sectionLabel}>Legal</Text>
      <View style={styles.card}>
        {row('Privacy policy', () => navigation.navigate('Legal', { doc: 'privacy' }), true)}
        {row('Terms of use', () => navigation.navigate('Legal', { doc: 'terms' }), false)}
      </View>

      {profile?.is_admin && (
        <>
          <Text style={styles.sectionLabel}>Havenly team</Text>
          <View style={styles.card}>
            {row('Manage housing', () => navigation.navigate('ManageHousing'), true)}
            {row('Check housemate cards', () => navigation.navigate('HousemateReview'), false)}
            {row('Review reports', () => navigation.navigate('ReviewQueue'), false)}
            {row('Manage events', () => navigation.navigate('ManageEvents'), false)}
            {row('Manage perks', () => navigation.navigate('ManagePerks'), false)}
          </View>
        </>
      )}

      </ScrollView>

    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.sand },
    ...rowCardStyles(colors),
    // ListRow's look (Profile and Community): 54 px rows, Hanken 700 15 px labels.
    row: { ...rowCardStyles(colors).row, minHeight: 54, gap: 12 },
    rowText: { ...rowCardStyles(colors).rowText, fontFamily: 'HankenGrotesk_700Bold' },
    rowTextOff: { fontFamily: 'HankenGrotesk_600SemiBold', color: colors.inkSoft },
    emailLabel: { fontSize: 14, color: colors.inkSoft },
    content: { paddingBottom: 40, width: '100%', maxWidth: 680, alignSelf: 'center' },
    emailValue: { flex: 1, fontSize: 14, color: colors.ink, textAlign: 'right' },
  });
}
