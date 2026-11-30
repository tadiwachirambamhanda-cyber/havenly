import React, { useCallback, useMemo, useState } from 'react';
import { View, StyleSheet, FlatList, RefreshControl } from 'react-native';
import { Text } from '@/components/Text';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '@/components/Icon';
import { PrimaryButton, StateBlock, TextButton } from '@/components/housing/parts';
import { BOLD, CardSkeletons, Content, GUTTER, ScreenTop, TITLE_FONT } from '@/components/community/ui';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/AuthContext';
import { useTheme } from '@/lib/ThemeContext';
import { useToast } from '@/lib/ToastContext';
import { reviewCard } from '@/lib/housematesApi';
import { LIFESTYLE_LABEL, budgetLine, genderLabel, type LifestyleKey } from '@/lib/housemates';
import type { ColorTokens } from '@/theme/tokens';

interface PendingCard {
  user_id: string; display_name: string; university: string | null; gender: 'female' | 'male' | null;
  budget_aed: number | null; move_in_month: string | null; area: string | null; lifestyle: LifestyleKey[];
  note: string | null; active: boolean; residence_name: string | null; spots_needed: number | null;
}

// For the Havenly team: cards wait here until approved. Only admins can read other students' cards or approve them
// (the database refuses everyone else), so this screen is safe to be reachable only from the team section of Settings.
export default function HousemateReviewScreen() {
  const insets = useSafeAreaInsets();
  const { profile: me } = useAuth();
  const { colors } = useTheme();
  const { showToast } = useToast();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [rows, setRows] = useState<PendingCard[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  // Decisions made on this visit: the card stays with a mint line saying what happened until the next load.
  const [decided, setDecided] = useState<Record<string, 'approved' | 'hidden'>>({});

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('pending_housemate_cards');
    if (error) { setFailed(true); setRows([]); return; }
    setFailed(false);
    setDecided({});
    setRows((data as PendingCard[]) ?? []);
  }, []);

  useFocusEffect(useCallback(() => { if (me?.is_admin) load(); }, [load, me?.is_admin]));

  const decide = async (card: PendingCard, status: 'approved' | 'hidden') => {
    setBusy(card.user_id);
    try {
      await reviewCard(card.user_id, status, status === 'hidden' ? 'Does not meet the housemate rules.' : undefined);
      setDecided((prev) => ({ ...prev, [card.user_id]: status }));
      showToast(status === 'approved' ? 'Approved' : 'Hidden');
    } catch {
      showToast('Couldn’t save that. Try again.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const waiting = rows ? rows.filter((c) => !decided[c.user_id]).length : 0;
  const header = (
    <Content style={{ paddingTop: insets.top + 10 }}>
      <ScreenTop title="Housemate cards to check" sub={rows && me?.is_admin ? `${waiting} waiting` : undefined} />
      {me?.is_admin ? (
        <Text style={styles.intro}>New and edited cards wait here until you approve them. A hidden card goes back to its owner with a note to edit it.</Text>
      ) : null}
    </Content>
  );

  let empty: React.ReactNode = null;
  if (!me?.is_admin) empty = <StateBlock icon="lock" title="Team only" body="Only the Havenly team can check housemate cards." />;
  else if (rows === null) empty = <CardSkeletons count={2} height={190} />;
  else if (failed) empty = <StateBlock icon="alert-circle" kind="error" title="We could not load the cards" body="Check your connection and try again." primary={{ label: 'Try again', onPress: () => { setRows(null); load(); } }} />;
  else if (rows.length === 0) empty = <StateBlock icon="check-circle" title="All caught up" body="No housemate cards are waiting for a check." />;

  return (
    <View style={styles.container}>
      <FlatList
        data={me?.is_admin ? rows ?? [] : []}
        keyExtractor={(c) => c.user_id}
        ListHeaderComponent={header}
        ListEmptyComponent={empty ? <Content>{empty}</Content> : undefined}
        contentContainerStyle={{ paddingBottom: insets.bottom + 60 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={colors.coral} />}
        renderItem={({ item }) => {
          const d = decided[item.user_id];
          const hasPrefs = item.budget_aed != null && !!item.move_in_month;
          return (
            <Content>
              <View style={styles.card}>
                <View style={styles.tags}>
                  <Text style={styles.kind}>Housemate card</Text>
                  {!hasPrefs ? (
                    <View style={styles.warnTag}><Icon name="alert-triangle" size={13} color={colors.errorText} /><Text style={styles.warnText}>No budget or move-in month on the profile</Text></View>
                  ) : null}
                  {!item.active ? <View style={styles.offTag}><Text style={styles.offText}>Switched off</Text></View> : null}
                </View>
                <Text style={styles.name}>{item.display_name}</Text>
                <Text style={styles.meta}>{[genderLabel(item.gender), item.university].filter(Boolean).join(' · ') || 'No gender or university given'}</Text>
                {hasPrefs ? <Text style={styles.line}>{budgetLine({ budget_aed: item.budget_aed!, move_in_month: item.move_in_month! })}</Text> : null}
                {item.area ? <Text style={styles.meta}>Area: {item.area}</Text> : null}
                {item.residence_name ? <Text style={styles.meta}>{`For ${item.residence_name}${item.spots_needed ? `, needs ${item.spots_needed}` : ''}`}</Text> : null}
                {item.lifestyle.length > 0 ? <Text style={styles.meta}>{item.lifestyle.map((k) => LIFESTYLE_LABEL[k]).join(' · ')}</Text> : null}
                {item.note ? <Text style={styles.note}>{item.note}</Text> : null}
                {d ? (
                  <View style={styles.done} accessibilityLiveRegion="polite">
                    <Icon name="check" size={16} color={colors.mintText} />
                    <Text style={styles.doneText}>{d === 'approved' ? 'Approved and on the board' : 'Hidden from the board'}</Text>
                  </View>
                ) : (
                  <View style={styles.actions}>
                    <PrimaryButton label="Approve" onPress={() => decide(item, 'approved')} loading={busy === item.user_id} height={48} style={{ flex: 1 }} />
                    <TextButton label="Hide" onPress={() => decide(item, 'hidden')} disabled={busy === item.user_id} accessibilityLabel={`Hide ${item.display_name}'s card`} style={styles.hide} />
                  </View>
                )}
              </View>
            </Content>
          );
        }}
      />
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.sand },
    intro: { fontSize: 14, lineHeight: 20, color: colors.inkSoft, paddingHorizontal: GUTTER, marginBottom: 14 },
    card: { backgroundColor: colors.white, borderRadius: 22, borderWidth: 1, borderColor: colors.line, marginHorizontal: GUTTER, marginBottom: 12, padding: 16, gap: 6 },
    tags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 2 },
    kind: { fontFamily: BOLD, fontSize: 13, letterSpacing: 0.6, textTransform: 'uppercase', color: colors.inkSoft },
    warnTag: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.errorBg, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 4, flexShrink: 1 },
    warnText: { fontFamily: BOLD, fontSize: 12.5, color: colors.errorText, flexShrink: 1 },
    offTag: { backgroundColor: colors.ink, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 4 },
    offText: { fontFamily: BOLD, fontSize: 12.5, color: colors.sand },
    name: { fontFamily: TITLE_FONT, fontSize: 17, letterSpacing: -0.3, color: colors.ink },
    meta: { fontSize: 13.5, lineHeight: 19, color: colors.inkSoft },
    line: { fontFamily: BOLD, fontSize: 14, color: colors.ink },
    note: { fontSize: 15, lineHeight: 22, color: colors.ink, marginTop: 2 },
    actions: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 8 },
    hide: { alignSelf: 'center', paddingHorizontal: 8 },
    done: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.mintBg, borderRadius: 14, paddingHorizontal: 12, minHeight: 48, marginTop: 8 },
    doneText: { flex: 1, fontFamily: BOLD, fontSize: 14, color: colors.mintText },
  });
}
