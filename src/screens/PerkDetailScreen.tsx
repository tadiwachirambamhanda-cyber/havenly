import React, { useCallback, useMemo, useState } from 'react';
import { View, StyleSheet, ScrollView, ActivityIndicator } from 'react-native';
import { useRoute, useFocusEffect, type RouteProp } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '@/components/Text';
import AnimatedPressable from '@/components/AnimatedPressable';
import { StateBlock } from '@/components/housing/parts';
import { CodeBox, usePerkCodes } from '@/components/community/PerkCard';
import { BrandMark } from '@/components/community/BrandMark';
import { BOLD, CardSkeletons, Content, GUTTER, ScreenTop, TITLE_FONT } from '@/components/community/ui';
import { useTheme } from '@/lib/ThemeContext';
import { eventWhen, isUpcoming } from '@/lib/community';
import { fetchPerk, type PerkRow } from '@/lib/communityApi';
import type { ColorTokens } from '@/theme/tokens';
import type { RootStackParamList } from '@/navigation/RootNavigator';

type Route = RouteProp<RootStackParamList, 'PerkDetail'>;

// One perk (F23): a sun header, the terms as a card of rows, my personal code in a dashed box, and "Get code"
// in a fixed bottom bar (claim_offer gives the same code every time).
export default function PerkDetailScreen() {
  const { perkId } = useRoute<Route>().params;
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const s = useMemo(() => styles(colors), [colors]);
  const [perk, setPerk] = useState<PerkRow | null | undefined | 'failed'>(undefined);
  const codes = usePerkCodes();

  const load = useCallback(async () => {
    try { setPerk(await fetchPerk(perkId)); } catch { setPerk('failed'); }
  }, [perkId]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const loaded = perk && perk !== 'failed' ? perk : null;
  const live = !!loaded && loaded.is_active && loaded.brand.is_active && (!loaded.ends_at || isUpcoming(loaded.ends_at));
  const code = loaded ? codes.codes[loaded.id] : undefined;
  const busy = !!loaded && codes.busy === loaded.id;

  const rows: { label: string; value: string }[] = loaded ? [
    loaded.address ? { label: 'Where', value: loaded.address } : null,
    { label: 'Ends', value: loaded.ends_at ? eventWhen(loaded.ends_at).replace(/, .*$/, '') : 'No end date' },
    { label: 'Brand', value: [loaded.brand.name, loaded.brand.category].filter(Boolean).join(' · ') },
    { label: 'How it works', value: 'Show your code at the counter. One code per student; tapping again shows the same code.' },
  ].filter((r): r is { label: string; value: string } => !!r) : [];

  return (
    <View style={s.container}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 10, paddingBottom: 32 }}>
        <Content>
          <ScreenTop title="Perk" />
          {perk === undefined ? <CardSkeletons count={2} height={150} /> : perk === 'failed' ? (
            <StateBlock icon="alert-circle" kind="error" title="We could not load this perk" body="Check your connection and try again."
              primary={{ label: 'Try again', onPress: () => { setPerk(undefined); load(); } }} />
          ) : perk === null ? (
            <StateBlock icon="gift" title="This perk is no longer available" body="It may have ended." />
          ) : (
            <>
              <View style={s.header}>
                <View style={s.brandRow}>
                  <BrandMark name={perk.brand.name} logoUrl={perk.brand.logo_url} onSun />
                  <Text style={s.kicker} numberOfLines={2}>STUDENT DEAL · {perk.brand.name.toUpperCase()}</Text>
                </View>
                <Text style={s.title} accessibilityRole="header">{perk.discount_label}</Text>
                <Text style={s.sub}>{perk.title}</Text>
              </View>

              {code ? <View style={s.codeWrap}><CodeBox code={code} /></View> : null}

              {perk.description ? <Text style={s.body}>{perk.description}</Text> : null}

              <View style={s.card}>
                {rows.map((r, i) => (
                  <View key={r.label} style={[s.row, i > 0 && s.divider]} accessible accessibilityLabel={`${r.label}: ${r.value}`}>
                    <Text style={s.rowLabel}>{r.label}</Text>
                    <Text style={s.rowValue}>{r.value}</Text>
                  </View>
                ))}
              </View>
            </>
          )}
        </Content>
      </ScrollView>

      {loaded ? (
        <View style={[s.bar, { paddingBottom: insets.bottom + 12 }]}>
          <Content>
            {code ? (
              <Text style={s.barNote}>Your code is above. Show it at the counter; it stays the same every time.</Text>
            ) : live ? (
              <AnimatedPressable
                onPress={() => codes.getCode(loaded.id)} disabled={busy} dimTo={0.85}
                accessibilityRole="button" accessibilityLabel="Get code" accessibilityState={{ disabled: busy, busy }}
                style={s.getCode}
              >
                {busy ? <ActivityIndicator color={colors.dealBg} /> : null}
                <Text style={s.getCodeText}>Get code</Text>
              </AnimatedPressable>
            ) : <Text style={s.barNote}>This perk has ended.</Text>}
          </Content>
        </View>
      ) : null}
    </View>
  );
}

function styles(colors: ColorTokens) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.sand },
    header: { backgroundColor: colors.dealBg, borderRadius: 22, padding: 18, marginHorizontal: GUTTER, gap: 4 },
    brandRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
    kicker: { flex: 1, fontFamily: BOLD, fontSize: 12, letterSpacing: 0.6, color: colors.dealText },
    title: { fontFamily: TITLE_FONT, fontSize: 27, lineHeight: 32, letterSpacing: -0.6, color: colors.dealText },
    sub: { fontFamily: BOLD, fontSize: 16, lineHeight: 21, color: colors.dealText },
    codeWrap: { marginHorizontal: GUTTER, marginTop: 4 },
    body: { fontSize: 15, lineHeight: 22, color: colors.inkBody, paddingHorizontal: GUTTER, marginTop: 16 },
    card: { marginHorizontal: GUTTER, marginTop: 16, backgroundColor: colors.white, borderRadius: 22, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 16 },
    row: { minHeight: 52, paddingVertical: 12, gap: 2, justifyContent: 'center' },
    divider: { borderTopWidth: 1, borderTopColor: colors.line },
    rowLabel: { fontSize: 13, color: colors.inkSoft },
    rowValue: { fontFamily: BOLD, fontSize: 15, lineHeight: 21, color: colors.ink },
    bar: { backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.line, paddingHorizontal: GUTTER, paddingTop: 12 },
    barNote: { fontSize: 14, lineHeight: 20, color: colors.inkSoft, textAlign: 'center', paddingVertical: 8 },
    // "Get code": filled sun text with the sun background as its text (README "Buttons"), 54 px, 14 px radius.
    getCode: { height: 54, borderRadius: 14, backgroundColor: colors.dealText, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
    getCodeText: { fontFamily: 'HankenGrotesk_800ExtraBold', fontSize: 16, color: colors.dealBg },
  });
}
