import React, { useCallback, useMemo, useState } from 'react';
import { View, StyleSheet, FlatList, RefreshControl } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '@/components/Text';
import Icon from '@/components/Icon';
import AnimatedPressable from '@/components/AnimatedPressable';
import { StateBlock, TagLine } from '@/components/housing/parts';
import { StaggerItem, useFirstLoadStagger } from '@/components/Stagger';
import { usePerkCodes } from '@/components/community/PerkCard';
import { BrandMark } from '@/components/community/BrandMark';
import { CardSkeletons, Content, GUTTER, ScreenTop, TITLE_FONT } from '@/components/community/ui';
import { useTheme } from '@/lib/ThemeContext';
import { perkHeadline } from '@/lib/community';
import { fetchPerks, type PerkRow } from '@/lib/communityApi';
import type { ColorTokens } from '@/theme/tokens';
import type { RootStackParamList } from '@/navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;

// Student perks (F23): active perks as white cards; a perk's page has "Get code" (the same personal code every time).
export default function PerksScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const s = useMemo(() => styles(colors), [colors]);
  const [perks, setPerks] = useState<PerkRow[] | null | 'failed'>(null);
  const [refreshing, setRefreshing] = useState(false);
  const codes = usePerkCodes();
  const entering = useFirstLoadStagger(Array.isArray(perks));

  const load = useCallback(async () => {
    try { setPerks(await fetchPerks()); } catch { setPerks('failed'); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  let empty: React.ReactNode = null;
  if (perks === null) empty = <CardSkeletons count={3} height={104} />;
  else if (perks === 'failed') empty = <StateBlock icon="alert-circle" kind="error" title="We could not load perks" body="Check your connection and try again." primary={{ label: 'Try again', onPress: () => { setPerks(null); load(); } }} />;
  else if (!perks.length) empty = <StateBlock icon="gift" title="No perks right now" body="Student discounts from brands near campus show up here." />;

  return (
    <View style={s.container}>
      <FlatList
        data={Array.isArray(perks) ? perks : []}
        keyExtractor={(p) => p.id}
        ListHeaderComponent={
          <Content style={{ paddingTop: insets.top + 10 }}>
            <ScreenTop title="Perks" />
            <Text style={s.intro}>Show your code at the counter. One code per student for each perk.</Text>
          </Content>
        }
        ListEmptyComponent={empty ? <Content>{empty}</Content> : undefined}
        renderItem={({ item, index }) => {
          const code = codes.codes[item.id];
          const where = item.address || item.brand.category;
          return (
            <Content>
              <StaggerItem entering={entering(index)}>
                <AnimatedPressable
                  style={s.card} onPress={() => navigation.navigate('PerkDetail', { perkId: item.id })} scaleTo={0.99}
                  accessibilityRole="button"
                  accessibilityLabel={[perkHeadline(item.discount_label, item.title), item.brand.name, where, 'Student deal', code ? `Your code ${code}` : null].filter(Boolean).join('. ')}
                  accessibilityHint="Opens the perk"
                >
                  <BrandMark name={item.brand.name} logoUrl={item.brand.logo_url} />
                  <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                    <Text style={s.headline} numberOfLines={2}>{perkHeadline(item.discount_label, item.title)}</Text>
                    <Text style={s.meta} numberOfLines={1}>{[item.brand.name, where].filter(Boolean).join(' · ')}</Text>
                    <TagLine items={['deal']} style={{ marginTop: 2 }} />
                    {code ? <Text style={s.code} numberOfLines={1}>Your code {code}</Text> : null}
                  </View>
                  <Icon name="chevron-right" size={16} color={colors.inkSoft} />
                </AnimatedPressable>
              </StaggerItem>
            </Content>
          );
        }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.coral} />}
      />
    </View>
  );
}

function styles(colors: ColorTokens) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.sand },
    intro: { fontSize: 14, lineHeight: 20, color: colors.inkSoft, paddingHorizontal: GUTTER, marginBottom: 14 },
    card: {
      flexDirection: 'row', alignItems: 'center', gap: 14, marginHorizontal: GUTTER, marginBottom: 12, padding: 16,
      backgroundColor: colors.white, borderRadius: 22, borderWidth: 1, borderColor: colors.line,
    },
    headline: { fontFamily: TITLE_FONT, fontSize: 17, lineHeight: 22, letterSpacing: -0.3, color: colors.ink },
    meta: { fontSize: 13, color: colors.inkSoft },
    code: { fontFamily: 'JetBrainsMono_500Medium', fontSize: 13, color: colors.dealText, marginTop: 2 },
  });
}
