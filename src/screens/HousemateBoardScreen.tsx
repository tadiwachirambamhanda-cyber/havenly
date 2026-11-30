import React, { useCallback, useMemo, useState } from 'react';
import { View, StyleSheet, FlatList, RefreshControl } from 'react-native';
import { Text, TextInput } from '@/components/Text';
import { useNavigation, useRoute, useFocusEffect, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '@/components/Icon';
import { StaggerItem, useFirstLoadStagger } from '@/components/Stagger';
import { FIELD_RADIUS, FilterRow, FilterTab, StateBlock, TextButton } from '@/components/housing/parts';
import { useAuth } from '@/lib/AuthContext';
import { useTheme } from '@/lib/ThemeContext';
import { useToast } from '@/lib/ToastContext';
import { fetchBoard } from '@/lib/housematesApi';
import type { BoardCard } from '@/lib/housemates';
import HousemateCard, { HousemateCardSkeletons } from '@/components/community/HousemateCard';
import { useHousemateActions } from '@/components/community/useHousemateActions';
import { Content, GUTTER, ScreenTop } from '@/components/community/ui';
import type { ColorTokens } from '@/theme/tokens';
import type { RootStackParamList } from '@/navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'HousemateBoard'>;

// Keyed by the account, so open report and block prompts and the loaded list reset if the account ever changes.
export default function HousemateBoardScreen() {
  const { session } = useAuth();
  return <HousemateBoard key={session?.user.id ?? 'signed-out'} />;
}

function HousemateBoard() {
  const navigation = useNavigation<Nav>();
  const { residenceId } = useRoute<Route>().params ?? {};
  const insets = useSafeAreaInsets();
  const { session, profile } = useAuth();
  const { colors } = useTheme();
  const { showToast } = useToast();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const myId = session?.user.id;
  const myUniversity = profile?.university ?? null;
  const myBudget = profile?.budget_aed ?? null;
  const myMoveIn = profile?.move_in_month ?? null;

  const [sameUniversity, setSameUniversity] = useState(false);
  const [withinBudget, setWithinBudget] = useState(false);
  const [myMonth, setMyMonth] = useState(false);
  const [area, setArea] = useState('');
  // The loaded list is tagged with the account it was loaded for, so a slow load for another account never shows.
  const [data, setData] = useState<{ owner: string | undefined; cards: BoardCard[]; failed: boolean } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const current = data && data.owner === myId ? data : null;
  const cards = current?.cards ?? [];

  const load = useCallback(async () => {
    try {
      const rows = await fetchBoard({
        university: sameUniversity ? myUniversity : null,
        maxBudget: withinBudget ? myBudget : null,
        moveIn: myMonth ? myMoveIn : null,
        area,
        residenceId: residenceId ?? null,
      });
      setData({ owner: myId, cards: rows, failed: false });
    } catch {
      setData({ owner: myId, cards: [], failed: true });
    }
  }, [sameUniversity, withinBudget, myMonth, area, residenceId, myUniversity, myBudget, myMoveIn, myId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const actions = useHousemateActions((userId) =>
    setData((prev) => (prev ? { ...prev, cards: prev.cards.filter((c) => c.user_id !== userId) } : prev)));

  const chip = (label: string, on: boolean, toggle: () => void, disabledReason?: string | null) => (
    <View key={label} style={disabledReason ? styles.chipDisabled : null}>
      <FilterTab label={label} selected={on} check onPress={() => (disabledReason ? showToast(disabledReason) : toggle())} />
    </View>
  );

  const openMyCard = () => navigation.navigate('MyHousemateCard', residenceId ? { residenceId } : undefined);
  // The sub line says who the board is for: the home (named once a card for it has loaded), my university when
  // that filter is on, or everyone.
  const homeName = residenceId ? cards.find((c) => c.residence_id === residenceId)?.residence_name : null;
  const sub = residenceId
    ? (homeName ? `For ${homeName}` : 'Students looking for housemates for this home')
    : sameUniversity && myUniversity ? myUniversity : 'Students who want to live together';
  const enter = useFirstLoadStagger(!!current && !current.failed);

  const header = (
    <Content style={{ paddingTop: insets.top + 10 }}>
      <ScreenTop title="Housemates" sub={sub} />
      <TextButton label="My housemate card" icon="user" onPress={openMyCard} style={styles.myCard} />
      <View style={styles.search}>
        <Icon name="search" size={18} color={colors.inkSoft} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search an area, for example Marina"
          placeholderTextColor={colors.inkSoft}
          value={area}
          onChangeText={setArea}
          returnKeyType="search"
          maxLength={80}
          accessibilityLabel="Search an area"
        />
      </View>
      <FilterRow style={styles.chipRow}>
        {chip('My university', sameUniversity, () => setSameUniversity((v) => !v), myUniversity ? null : 'Add your university in Edit profile first.')}
        {chip('Within my budget', withinBudget, () => setWithinBudget((v) => !v), myBudget != null ? null : 'Add your budget in Edit profile first.')}
        {chip('My move-in month', myMonth, () => setMyMonth((v) => !v), myMoveIn ? null : 'Add your move-in month in Edit profile first.')}
      </FilterRow>
      <Text style={styles.count}>{current ? (cards.length === 1 ? '1 student' : `${cards.length} students`) : ' '}</Text>
    </Content>
  );

  const renderCard = ({ item, index }: { item: BoardCard; index: number }) => (
    <Content>
      <StaggerItem entering={enter(index)}>
        <HousemateCard
          card={item}
          busy={actions.busyId === item.user_id}
          onMessage={() => actions.message(item)}
          onReport={() => actions.report(item)}
          onBlock={() => actions.block(item)}
        />
      </StaggerItem>
    </Content>
  );

  let empty: React.ReactNode = null;
  if (!current) {
    empty = <HousemateCardSkeletons count={2} />;
  } else if (current.failed) {
    empty = <StateBlock icon="alert-circle" kind="error" title="We could not load the board" body="Check your connection and try again."
      primary={{ label: 'Try again', onPress: () => { setData(null); load(); } }} />;
  } else if (cards.length === 0) {
    empty = <StateBlock icon="users" title="No one here yet" body="New cards appear after the team has checked them. Make your own card so others can find you."
      primary={{ label: 'Make my card', onPress: openMyCard }} />;
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={cards}
        keyExtractor={(c) => c.user_id}
        renderItem={renderCard}
        ListHeaderComponent={header}
        ListEmptyComponent={empty ? <Content>{empty}</Content> : undefined}
        contentContainerStyle={{ paddingBottom: insets.bottom + 60 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.coral} />}
        keyboardShouldPersistTaps="handled"
      />
      {actions.element}
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.sand },
    myCard: { marginHorizontal: GUTTER, marginTop: -6, marginBottom: 8 },
    search: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: GUTTER, height: 52, borderRadius: FIELD_RADIUS, borderWidth: 1.5, borderColor: colors.fieldLine, backgroundColor: colors.white, paddingHorizontal: 14 },
    searchInput: { flex: 1, fontSize: 16, color: colors.ink, outlineStyle: 'none' } as never,
    chipRow: { marginTop: 6, marginBottom: 12 },
    chipDisabled: { opacity: 0.6 },
    count: { fontFamily: 'HankenGrotesk_600SemiBold', fontSize: 13, color: colors.inkSoft, paddingHorizontal: GUTTER, marginBottom: 10 },
  });
}
