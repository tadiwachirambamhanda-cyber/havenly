import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Text } from '@/components/Text';
import ScreenHeader from '@/components/ScreenHeader';
import AlertSettings from '@/components/AlertSettings';
import Skeleton from '@/components/Skeleton';
import { StateBlock } from '@/components/housing/parts';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/AuthContext';
import { useTheme } from '@/lib/ThemeContext';
import { spacing } from '@/theme/tokens';
import type { ColorTokens } from '@/theme/tokens';
import type { RootStackParamList } from '@/navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;

interface PrivateRow {
  budget_aed: number | null; gender: string | null;
  alert_new_places: boolean | null; alert_price_drops: boolean | null;
}

// Alerts, opened from Profile (design/handoff/ProfilePremium.dc.html, Option 1: "Alerts open their own small page").
// The two switches themselves are the existing AlertSettings block.
export default function AlertsScreen() {
  const navigation = useNavigation<Nav>();
  const { session, isGuest } = useAuth();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  // Tagged with the account it was loaded for, like Profile: a slow load for another account is never shown.
  const [data, setData] = useState<{ owner: string; row: PrivateRow | null; failed: boolean } | null>(null);
  const mine = data && data.owner === session?.user.id ? data : null;

  // Only the latest request may update the screen.
  const latestLoad = useRef(0);
  const load = useCallback(async () => {
    const userId = session?.user.id;
    if (!userId) return;
    const loadId = ++latestLoad.current;
    const { data: row, error } = await supabase.from('profile_private')
      .select('budget_aed, gender, alert_new_places, alert_price_drops').eq('user_id', userId).maybeSingle();
    if (loadId !== latestLoad.current) return;
    setData({ owner: userId, row: (row as PrivateRow | null) ?? null, failed: !!error });
  }, [session]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <View style={styles.container}>
      <ScreenHeader title="Alerts" />
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <Text style={styles.intro}>We tell you in Notifications. Each switch saves straight away.</Text>
        {!mine ? (
          <View accessibilityLabel="Loading your alerts" style={styles.skeletonCard}>
            <Skeleton style={{ height: 16, width: '60%' }} />
            <Skeleton style={{ height: 13, width: '85%' }} />
            <View style={{ height: 14 }} />
            <Skeleton style={{ height: 16, width: '55%' }} />
            <Skeleton style={{ height: 13, width: '80%' }} />
          </View>
        ) : mine.failed ? (
          <StateBlock
            icon="alert-circle" kind="error" title="We could not load your alerts"
            body="Check your connection and try again." primary={{ label: 'Try again', onPress: load }}
          />
        ) : (
          <AlertSettings
            // A new account or a fresh load starts the switches from what is saved.
            key={mine.owner}
            userId={mine.owner}
            isGuest={isGuest}
            budgetAed={mine.row?.budget_aed}
            gender={mine.row?.gender}
            saved={mine.row}
            onEditProfile={() => navigation.navigate('EditProfile')}
          />
        )}
      </ScrollView>
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.sand },
    intro: { fontSize: 14, lineHeight: 20, color: colors.inkSoft, paddingHorizontal: spacing.lg, marginTop: 4, marginBottom: 14 },
    skeletonCard: { backgroundColor: colors.white, borderRadius: 14, borderWidth: 1, borderColor: colors.line, marginHorizontal: spacing.lg, padding: 16, gap: 8 },
  });
}
