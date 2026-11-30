import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, StyleSheet, FlatList, RefreshControl } from 'react-native';
import { Text } from '@/components/Text';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import Icon from '@/components/Icon';
import AnimatedPressable from '@/components/AnimatedPressable';
import { StaggerItem, useFirstLoadStagger } from '@/components/Stagger';
import RollingAed from '@/components/RollingAed';
import BackButton from '@/components/BackButton';
import BurstHeart from '@/components/BurstHeart';
import PhotoPlaceholder from '@/components/PhotoPlaceholder';
import { haptics } from '@/lib/haptics';
import Skeleton from '@/components/Skeleton';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/AuthContext';
import { useTheme } from '@/lib/ThemeContext';
import { useToast } from '@/lib/ToastContext';
import { useFirstOpen } from '@/lib/firstOpenStore';
import { formatAed, setResidenceSaved } from '@/lib/housing';
import { CARD_RADIUS, FilterRow, FilterTab, StateBlock, TagLine } from '@/components/housing/parts';
import { ArrowDownIcon } from '@/components/housing/arrowDownIcon';
import { billsLine, isDeal, isWholeHome, orderByIds, placesCountLabel, priceInfo } from '@/components/housing/listingModel';
import {
  SAVED_SORT_LABEL, effectiveSavedSort, priceDrops, reinsertAt, savedMetaLine, savedSortChoices, sortSaved, type PriceDrop, type PriceDropNote, type SavedSort,
} from '@/components/housing/savedModel';
import type { ColorTokens } from '@/theme/tokens';
import type { Residence } from '@/types';
import type { RootStackParamList } from '@/navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const BIG_PHOTO = 150;
const ROW_PHOTO = 110;

// Saved as a shortlist (design/handoff/SavedPremium.dc.html, Option 1): sort by newest, cheapest or closest,
// the first place as a big card and the rest as compact rows, and a mint line on any place that got cheaper.
export default function SavedScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { session, profile } = useAuth();
  const { colors } = useTheme();
  const { showToast } = useToast();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const myId = session?.user.id;
  // The account signed in right now, read by an Undo that runs after the remove.
  const myIdRef = useRef(myId);
  useEffect(() => { myIdRef.current = myId; }, [myId]);
  // The same university Housing measures commutes from: the profile's when signed in (and in the demo),
  // else the one picked on the first open.
  const firstOpen = useFirstOpen();
  const myUniversity = myId ? profile?.university ?? null : firstOpen.visitor.answers.university ?? null;

  // The loaded list is tagged with the account it was loaded for. A slow load that finishes after the
  // account changed is tagged with the old account and is never shown, so one person never sees another's
  // saved places (or their price drops) on a shared device.
  const [data, setData] = useState<{ owner: string | undefined; rows: Residence[]; drops: Record<string, PriceDrop>; failed: boolean } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [sortChoice, setSortChoice] = useState<SavedSort>('newest');
  const current = data && data.owner === myId ? data : null;
  const loaded = current !== null;
  const rows = useMemo(() => current?.rows ?? [], [current]);
  const drops = current?.drops ?? {};
  const failed = current?.failed ?? false;
  const sort = effectiveSavedSort(sortChoice, myUniversity);
  const sorted = useMemo(() => sortSaved(rows, sort, myUniversity), [rows, sort, myUniversity]);
  // Cards come in one after another on the first load only.
  const enter = useFirstLoadStagger(loaded && !failed);

  const load = useCallback(async () => {
    if (!myId) { setData({ owner: myId, rows: [], drops: {}, failed: false }); return; }
    try {
      const saved = await supabase.from('saved_residences').select('residence_id, created_at').eq('user_id', myId).order('created_at', { ascending: false });
      if (saved.error) throw saved.error;
      const ids = ((saved.data as { residence_id: string }[]) ?? []).map((r) => r.residence_id);
      if (ids.length === 0) { setData({ owner: myId, rows: [], drops: {}, failed: false }); return; }
      const res = await supabase.from('residences').select('*, room_types(*)').eq('is_active', true).in('id', ids);
      if (res.error) throw res.error;
      const list = orderByIds((res.data as Residence[]) ?? [], ids);
      // The price-drop alerts Havenly already sent for these places. Extra information only: if this fails,
      // the list still shows, just without drop lines.
      let notes: PriceDropNote[] = [];
      try {
        const n = await supabase.from('notifications')
          .select('residence_id, old_price_aed, new_price_aed, created_at')
          .eq('recipient_id', myId).eq('type', 'price_drop').in('residence_id', ids)
          .order('created_at', { ascending: false });
        if (!n.error) notes = (n.data as PriceDropNote[]) ?? [];
      } catch {
        notes = [];
      }
      setData({ owner: myId, rows: list, drops: priceDrops(list, notes), failed: false });
    } catch {
      setData({ owner: myId, rows: [], drops: {}, failed: true });
    }
  }, [myId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const unsave = async (r: Residence) => {
    if (!myId) return;
    const owner = myId;
    haptics.tap();
    const index = rows.findIndex((x) => x.id === r.id);
    const edit = (change: (list: Residence[]) => Residence[]) =>
      setData((prev) => (prev && prev.owner === owner ? { ...prev, rows: change(prev.rows) } : prev));
    edit((list) => list.filter((x) => x.id !== r.id));
    try {
      await setResidenceSaved(owner, r.id, false);
    } catch {
      // Put back only this place, so another removal that already succeeded stays removed. No Undo here:
      // nothing was removed (the demo, for one, blocks every write).
      edit((list) => reinsertAt(list, r, index));
      showToast('Couldn’t remove it from your saved list. Try again.', 'error');
      return;
    }
    showToast('Removed from saved', 'success', {
      label: 'Undo',
      onPress: async () => {
        // Undo belongs to the account that removed the place; after a sign-out or switch it does nothing.
        if (myIdRef.current !== owner) return;
        edit((list) => reinsertAt(list, r, index));
        try {
          await setResidenceSaved(owner, r.id, true);
        } catch {
          edit((list) => list.filter((x) => x.id !== r.id));
          showToast('Couldn’t save it again. Try again.', 'error');
        }
      },
    });
  };

  // Saved is a screen opened from Housing (no longer a tab), so it has its own way back.
  const header = (
    <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
      <BackButton style={styles.back}>
        <Icon name="arrow-left" size={18} color={colors.ink} />
      </BackButton>
      <Text style={styles.title} accessibilityRole="header">Saved</Text>
      {loaded && !failed ? <Text style={styles.count}>{placesCountLabel(rows.length)}</Text> : null}
    </View>
  );

  if (!loaded) {
    return (
      <View style={styles.container} accessibilityLabel="Loading saved places">
        {header}
        {/* The shortlist's shape: the big card, then compact rows. */}
        <View style={styles.card}>
          <Skeleton style={{ height: BIG_PHOTO, borderRadius: 0 }} />
          <View style={[styles.bigBody, { gap: 8 }]}>
            <Skeleton style={{ height: 22, width: '45%' }} />
            <Skeleton style={{ height: 16, width: '70%' }} />
            <Skeleton style={{ height: 14, width: '60%' }} />
          </View>
        </View>
        {[0, 1].map((i) => (
          <View key={i} style={[styles.card, styles.row]}>
            <Skeleton style={{ width: ROW_PHOTO, minHeight: 104, borderRadius: 0 }} />
            <View style={[styles.rowBody, { gap: 7 }]}>
              <Skeleton style={{ height: 18, width: '50%' }} />
              <Skeleton style={{ height: 15, width: '80%' }} />
              <Skeleton style={{ height: 13, width: '65%' }} />
            </View>
          </View>
        ))}
      </View>
    );
  }
  if (failed) {
    return (
      <View style={styles.container}>
        {header}
        <StateBlock icon="alert-circle" kind="error" title="We could not load your saved places" body="Your connection may have dropped. Try again; nothing you saved has been lost."
          primary={{ label: 'Try again', onPress: () => { setData(null); load(); } }} />
      </View>
    );
  }

  // Sorting only means something with two places or more.
  const sortRow = rows.length > 1 ? (
    <FilterRow scroll={false} style={styles.sortRow}>
      {savedSortChoices(myUniversity).map((s) => (
        <FilterTab key={s} label={SAVED_SORT_LABEL[s]} selected={sort === s} onPress={() => setSortChoice(s)} accessibilityLabel={`Sort: ${SAVED_SORT_LABEL[s]}`} />
      ))}
    </FilterRow>
  ) : null;

  const renderItem = ({ item, index }: { item: Residence; index: number }) => {
    const big = index === 0;
    const entering = enter(index);
    const { now, was } = priceInfo(item);
    const drop = drops[item.id];
    // A drop since saving strikes through the old price; otherwise a student deal strikes through the normal one.
    const struck = drop ? drop.old : was;
    const meta = savedMetaLine(item, myUniversity);
    const per = isWholeHome(item) ? 'a month for the home' : 'a month';
    const dropText = drop ? `${formatAed(drop.saving)} cheaper since you saved it` : null;
    const label = [
      item.name,
      meta,
      now != null ? `${formatAed(now)} ${per}` : 'Price on request',
      drop && dropText ? `${dropText}, was ${formatAed(drop.old)}` : null,
    ].filter(Boolean).join(', ');
    const photo = item.photo_urls[0] ? (
      <Image source={{ uri: item.photo_urls[0] }} style={[StyleSheet.absoluteFill, { backgroundColor: colors.photo }]} contentFit="cover" transition={200} />
    ) : (
      <PhotoPlaceholder icon="home" style={StyleSheet.absoluteFill} />
    );
    const text = (
      <>
        {drop ? (
          <View style={styles.dropLine}>
            <ArrowDownIcon size={14} color={colors.mintText} weight="bold" />
            {/* Rolls up from 0 while the card first comes in; otherwise it just shows. */}
            <RollingAed
              style={styles.dropText}
              values={[drop.saving]}
              from={entering ? [0] : undefined}
              format={([n]) => `${formatAed(n)} cheaper since you saved it`}
            />
          </View>
        ) : null}
        <View style={styles.priceLine}>
          {now != null ? <Text style={[styles.price, !big && styles.priceSmall]}>{formatAed(now)}</Text> : <Text style={styles.priceMissing}>Price on request</Text>}
          {now != null ? <Text style={styles.per}>{per}</Text> : null}
          {struck != null && now != null ? <Text style={styles.was}>{struck.toLocaleString('en-US')}</Text> : null}
        </View>
        <Text style={styles.name} numberOfLines={big ? 2 : 1}>{item.name}</Text>
        <Text style={styles.meta} numberOfLines={2}>{meta}</Text>
        <TagLine items={[item.is_sample && 'sample', !item.is_sample && item.is_verified && 'verified', isDeal(item) && 'deal', item.bills_included === true && 'bills']} />
        {item.bills_included !== true ? <Text style={styles.bills} numberOfLines={big ? 2 : 1}>{billsLine(item)}</Text> : null}
      </>
    );
    return (
      <StaggerItem entering={entering}>
      {/* The heart sits over the card as a sibling, never a button inside the card's button (invalid on the web). */}
      <View style={styles.cardWrap}>
      <AnimatedPressable
        style={[styles.card, styles.cardFlush, !big && styles.row]}
        scaleTo={0.99}
        accessibilityRole="button"
        accessibilityLabel={label}
        // Removing is also offered as an action on the card itself, so screen-reader users need not find the heart.
        accessibilityActions={[{ name: 'unsave', label: 'Remove from saved' }]}
        onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'unsave') unsave(item); }}
        onPress={() => navigation.navigate('ResidenceDetail', { residenceId: item.id })}
      >
        {big ? <View style={styles.bigPhoto}>{photo}</View> : <View style={styles.rowPhoto}>{photo}</View>}
        <View style={big ? styles.bigBody : styles.rowBody}>{text}</View>
      </AnimatedPressable>
        <AnimatedPressable
          style={[styles.heart, big ? styles.heartBig : styles.heartRow]} scaleTo={0.92} onPress={() => unsave(item)}
          accessibilityRole="button" accessibilityLabel={`Remove ${item.name} from saved`}
        >
          <BurstHeart active size={20} color={colors.coral} activeColor={colors.coral} />
        </AnimatedPressable>
      </View>
      </StaggerItem>
    );
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={sorted}
        keyExtractor={(r) => r.id}
        ListHeaderComponent={<>{header}{sortRow}</>}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24, flexGrow: 1 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.coral} />}
        ListEmptyComponent={
          <StateBlock icon="heart" title="Nothing saved yet" body="Tap the heart on any place in Housing and it will wait for you here."
            primary={{ label: 'Find a place', onPress: () => navigation.navigate('MainTabs', { screen: 'Housing' }) }} />
        }
        renderItem={renderItem}
      />
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.sand },
    header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingBottom: 12, gap: 12 },
    back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
    title: { flex: 1, fontFamily: 'SchibstedGrotesk_800ExtraBold', fontSize: 31, lineHeight: 36, letterSpacing: -0.8, color: colors.ink },
    count: { fontFamily: 'HankenGrotesk_600SemiBold', fontSize: 14, color: colors.inkSoft },
    sortRow: { marginBottom: 16 },
    card: { backgroundColor: colors.white, borderRadius: CARD_RADIUS, borderWidth: 1, borderColor: colors.line, overflow: 'hidden', marginHorizontal: 20, marginBottom: 12 },
    cardWrap: { marginHorizontal: 20, marginBottom: 12 },
    cardFlush: { marginHorizontal: 0, marginBottom: 0 },
    row: { flexDirection: 'row' },
    bigPhoto: { height: BIG_PHOTO, backgroundColor: colors.photo },
    bigBody: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 14, gap: 3 },
    rowPhoto: { width: ROW_PHOTO, minHeight: 104, backgroundColor: colors.photo },
    // Room on the right for the heart.
    rowBody: { flex: 1, minWidth: 0, paddingLeft: 12, paddingRight: 48, paddingVertical: 10, gap: 2 },
    heart: { position: 'absolute', width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
    // One more than the design's 10 / 4: the heart now sits outside the card's 1 px border.
    heartBig: { top: 11, right: 11, backgroundColor: colors.white },
    heartRow: { top: 5, right: 5 },
    dropLine: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    dropText: { flexShrink: 1, fontFamily: 'HankenGrotesk_700Bold', fontSize: 13, lineHeight: 18, color: colors.mintText },
    priceLine: { flexDirection: 'row', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' },
    price: { fontFamily: 'SchibstedGrotesk_800ExtraBold', fontSize: 20, letterSpacing: -0.4, color: colors.ink },
    priceSmall: { fontSize: 18 },
    priceMissing: { fontFamily: 'SchibstedGrotesk_800ExtraBold', fontSize: 16, color: colors.inkSoft },
    per: { fontSize: 13, color: colors.inkSoft },
    was: { fontSize: 13, color: colors.inkSoft, textDecorationLine: 'line-through', fontVariant: ['tabular-nums'] },
    name: { fontFamily: 'HankenGrotesk_700Bold', fontSize: 15, color: colors.ink },
    meta: { fontSize: 13, color: colors.inkSoft },
    bills: { fontSize: 12, color: colors.inkMuted },
  });
}
