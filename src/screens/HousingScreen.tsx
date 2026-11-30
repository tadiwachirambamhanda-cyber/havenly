import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, StyleSheet, FlatList, RefreshControl, Pressable } from 'react-native';
import { Text, TextInput } from '@/components/Text';
import { RoofH, Wordmark } from '@/components/Brand';
import { useNavigation, useFocusEffect, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { Image } from 'expo-image';
import PhotoPlaceholder from '@/components/PhotoPlaceholder';
import Icon from '@/components/Icon';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/AuthContext';
import { useTheme } from '@/lib/ThemeContext';
import { useToast } from '@/lib/ToastContext';
import { haptics } from '@/lib/haptics';
import { shouldOfferSavedTip } from '@/lib/tips';
import { claimTip, dismissTip, useTipVisible } from '@/lib/tipsStore';
import OneTimeTip from '@/components/OneTimeTip';
import { useRequireAccount } from '@/lib/requireAccount';
import { formatAed, setResidenceSaved } from '@/lib/housing';
import { LISTING_TYPE_LABEL } from '@/lib/listing';
import AnimatedPressable from '@/components/AnimatedPressable';
import BurstHeart from '@/components/BurstHeart';
import Skeleton from '@/components/Skeleton';
import {
  BottomSheet, CARD_RADIUS, FIELD_RADIUS, FilterTab, PrimaryButton, SearchBarRow, StateBlock, TagLine, TextButton,
} from '@/components/housing/parts';
import { takePendingReturn } from '@/components/housing/pendingReturn';
import { housingTitle, presetFrom, presetFromAnswers, presetKey } from '@/lib/firstOpen';
import { useAccountKind, useFirstOpen } from '@/lib/firstOpenStore';
import {
  EMPTY_FILTERS, KIND_GROUP_LABEL, PRICE_CAPS, WHO_LABEL, activeFilterCount, billsLine, commuteText, eachPersonLine, filterAndSort,
  filterButtonA11yLabel, filtersActive, isDeal, isWholeHome, pickCommute, placesCountLabel, priceInfo, pricePillLabel, searchA11yLabel,
  searchSummary, showPlacesLabel, sortLabel, type Filters, type SortChoice,
} from '@/components/housing/listingModel';
import type { ColorTokens } from '@/theme/tokens';
import type { GenderPolicy, ListingType, Residence } from '@/types';
import type { MainTabParamList, RootStackParamList } from '@/navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const KINDS: ListingType[] = ['residence', 'shared_room', 'private_room', 'studio', 'home'];
const WHO: GenderPolicy[] = ['mixed', 'female_only', 'male_only'];
const BEDROOMS = [1, 2, 3] as const;
const SORTS: SortChoice[] = ['recommended', 'price_low', 'price_high', 'newest'];

export default function HousingScreen() {
  const navigation = useNavigation<Nav>();
  // The same screen is the Housing tab and, signed out, the PublicHousing stack screen (which has no params).
  const tabNavigation = useNavigation<BottomTabNavigationProp<MainTabParamList, 'Housing'>>();
  const route = useRoute<RouteProp<MainTabParamList, 'Housing'>>();
  const { session, profile, isGuest } = useAuth();
  const { colors } = useTheme();
  const { showToast } = useToast();
  const requireAccount = useRequireAccount();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const myId = session?.user.id;
  // The first-open answers. Signed in (and in demo): the profile's university and budget, and the kind of place
  // saved on this phone for the account. Signed out: the answers kept on this phone. Nothing leaves the phone.
  const firstOpen = useFirstOpen();
  const accountKind = useAccountKind(myId);
  const myUniversity = myId ? profile?.university ?? null : firstOpen.visitor.answers.university ?? null;
  const preset = useMemo(
    () => (myId ? presetFrom({ budgetAed: profile?.budget_aed ?? null, kind: accountKind }) : presetFromAnswers(firstOpen.visitor.answers)),
    [myId, profile?.budget_aed, accountKind, firstOpen.visitor.answers],
  );

  const [residences, setResidences] = useState<Residence[]>([]);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  // The one-time "Saved" tip shows under the card that was saved first (only after the save went through).
  const [savedTipFor, setSavedTipFor] = useState<string | null>(null);
  const savedTipVisible = useTipVisible('saved');
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  // The one search-and-filters sheet. `focusSearch`: opened from the bar, so the search field takes focus.
  const [sheet, setSheet] = useState<{ open: boolean; focusSearch: boolean }>({ open: false, focusSearch: false });
  const searchRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  // autoFocus is not enough: on the web the Modal moves focus to itself as it opens, so focus after it settles.
  useEffect(() => {
    if (!sheet.open || !sheet.focusSearch) return;
    const t = setTimeout(() => searchRef.current?.focus(), 320);
    return () => clearTimeout(t);
  }, [sheet.open, sheet.focusSearch]);
  const [sort, setSort] = useState<SortChoice>('recommended');
  const [sortOpen, setSortOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const [residenceRes, savedRes] = await Promise.all([
        supabase.from('residences').select('*, room_types(*)').eq('is_active', true).order('created_at', { ascending: false }),
        myId ? supabase.from('saved_residences').select('residence_id').eq('user_id', myId) : Promise.resolve({ data: [], error: null }),
      ]);
      if (residenceRes.error) throw residenceRes.error;
      setResidences((residenceRes.data as Residence[]) ?? []);
      setSavedIds(new Set(((savedRes.data as { residence_id: string }[]) ?? []).map((r) => r.residence_id)));
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    }
    setLoaded(true);
  }, [myId]);

  useFocusEffect(useCallback(() => {
    load();
    // Someone who made an account from a listing lands back on that listing.
    if (myId) {
      const back = takePendingReturn();
      if (back) navigation.navigate('ResidenceDetail', { residenceId: back });
    }
  }, [load, myId, navigation]));

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const toggleSaved = async (residence: Residence) => {
    if (!requireAccount('save', residence.id)) return;
    if (!myId) return;
    const willSave = !savedIds.has(residence.id);
    haptics.tap();
    setSavedIds((prev) => {
      const next = new Set(prev);
      if (willSave) next.add(residence.id); else next.delete(residence.id);
      return next;
    });
    try {
      await setResidenceSaved(myId, residence.id, willSave);
      if (shouldOfferSavedTip({ saved: willSave, succeeded: true, isGuest, signedIn: !!myId }) && (await claimTip('saved'))) setSavedTipFor(residence.id);
    } catch {
      setSavedIds((prev) => {
        const next = new Set(prev);
        if (willSave) next.delete(residence.id); else next.add(residence.id);
        return next;
      });
      showToast('Couldn’t update your saved list. Try again.', 'error');
    }
  };

  const visible = useMemo(() => filterAndSort(residences, filters, sort, myUniversity), [residences, filters, sort, myUniversity]);

  const anyFilter = filtersActive(filters);
  const clearAll = () => setFilters(EMPTY_FILTERS);
  const openSheet = (focusSearch: boolean) => { haptics.tap(); setSortOpen(false); setSheet({ open: true, focusSearch }); };
  const closeSheet = () => setSheet((s) => ({ ...s, open: false }));
  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }));

  // The filters start from the first-open answers, once per set of answers (changing them applies the new set).
  const presetId = `${myId ?? 'visitor'}:${presetKey(preset)}`;
  // When the answers change to "nothing narrows the list", the old pre-set comes off too.
  const [appliedPreset, setAppliedPreset] = useState<{ id: string; preset: typeof preset } | null>(null);
  if (presetId !== appliedPreset?.id) {
    const previous = appliedPreset?.preset ?? null;
    setAppliedPreset({ id: presetId, preset });
    if (preset) {
      setFilters((f) => ({ ...f, maxMonthly: preset.maxMonthly, kind: preset.kind, kindGroup: preset.kindGroup, bedrooms: preset.kind === 'home' ? f.bedrooms : null }));
    } else if (previous) {
      setFilters((f) => ({
        ...f,
        maxMonthly: f.maxMonthly === previous.maxMonthly ? null : f.maxMonthly,
        kind: f.kind === previous.kind ? null : f.kind,
        kindGroup: f.kindGroup === previous.kindGroup ? null : f.kindGroup,
      }));
    }
  }

  // An area tag tapped in Community opens this tab with { area }: it fills the search, then the param is
  // cleared so tapping the same tag again later still works.
  const areaParam = route.params?.area;
  const [appliedArea, setAppliedArea] = useState<string | undefined>(undefined);
  if (areaParam !== appliedArea) {
    setAppliedArea(areaParam);
    if (areaParam) setFilters((f) => ({ ...f, query: areaParam }));
  }
  useEffect(() => {
    if (areaParam) tabNavigation.setParams({ area: undefined });
  }, [areaParam, tabNavigation]);
  // Picking a kind other than a whole home drops the bedroom count, which only applies to homes.
  const pickKind = (kind: ListingType | null) => set(kind === 'home' ? { kind, kindGroup: null } : { kind, kindGroup: null, bedrooms: null });
  // "A room": any residence, shared room or private room.
  const pickRoomGroup = () => set({ kind: null, kindGroup: 'room', bedrooms: null });
  // A bedroom count means a whole home.
  const pickBedrooms = (b: 1 | 2 | 3) => (filters.bedrooms === b ? set({ bedrooms: null }) : set({ bedrooms: b, kind: 'home', kindGroup: null }));

  // Opens the Community tab, where students talk about areas.
  // Signed out there is no MainTabs (Housing is the PublicHousing stack screen), so ask for an account first.
  const openCommunity = () => { if (requireAccount('community')) navigation.navigate('MainTabs', { screen: 'Community' }); };

  // A choice inside the sheet: plain words with a check and the berry underline when chosen (Buttons spec, no pills).
  const option = (key: string, label: string, selected: boolean, onPress: () => void) => (
    <FilterTab key={key} label={label} selected={selected} check onPress={() => { haptics.tap(); onPress(); }} />
  );

  const summary = searchSummary(filters, myUniversity);
  const filterCount = activeFilterCount(filters);

  const sheetBody = (
    <>
      <Text style={[styles.sheetLabel, { marginTop: 8 }]}>Search</Text>
      <View style={styles.search}>
        <Icon name="search" size={18} color={colors.inkSoft} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search a university or an area"
          placeholderTextColor={colors.inkSoft}
          value={filters.query}
          onChangeText={(query) => set({ query })}
          onSubmitEditing={closeSheet}
          ref={searchRef}
          accessibilityLabel="Search a university or an area"
          returnKeyType="search"
          maxLength={80}
        />
        {filters.query ? (
          <AnimatedPressable onPress={() => set({ query: '' })} accessibilityRole="button" accessibilityLabel="Clear search" style={styles.clearBtn}>
            <Icon name="x" size={16} color={colors.inkSoft} />
          </AnimatedPressable>
        ) : null}
      </View>

      <Text style={styles.sheetLabel}>Budget a month</Text>
      <View style={styles.optionWrap}>
        {PRICE_CAPS.map((cap) => option(`cap${cap}`, pricePillLabel(cap), filters.maxMonthly === cap, () => set({ maxMonthly: cap })))}
        {option('any', 'No limit', filters.maxMonthly == null, () => set({ maxMonthly: null }))}
      </View>

      <Text style={styles.sheetLabel}>Kind of place</Text>
      <View style={styles.optionWrap}>
        {option('any', 'Any kind', filters.kind == null && filters.kindGroup == null, () => pickKind(null))}
        {option('room', KIND_GROUP_LABEL, filters.kindGroup === 'room', pickRoomGroup)}
        {KINDS.map((k) => option(k, LISTING_TYPE_LABEL[k], filters.kind === k, () => pickKind(k)))}
      </View>

      <Text style={styles.sheetLabel}>Who it’s for</Text>
      <View style={styles.optionWrap}>
        {option('any', 'Anyone', filters.gender == null, () => set({ gender: null }))}
        {WHO.map((g) => option(g, WHO_LABEL[g], filters.gender === g, () => set({ gender: g })))}
      </View>

      <Text style={styles.sheetLabel}>Bedrooms (whole homes)</Text>
      <View style={styles.optionWrap}>
        {BEDROOMS.map((b) => option(`bed${b}`, `${b} bedroom${b === 1 ? '' : 's'}`, filters.bedrooms === b, () => pickBedrooms(b)))}
      </View>

      <Text style={styles.sheetLabel}>More</Text>
      <View style={styles.optionWrap}>
        {option('bills', 'Bills included', filters.billsIncluded, () => set({ billsIncluded: !filters.billsIncluded }))}
        {option('deal', 'Student deal', filters.studentDeal, () => set({ studentDeal: !filters.studentDeal }))}
        {option('verified', 'Verified by Havenly', filters.verified, () => set({ verified: !filters.verified }))}
      </View>

      {/* Signed-out visitors change their first-open answers here (accounts do it in Profile). */}
      {!myId ? (
        <TextButton
          label="Change my answers" style={{ marginTop: 14 }}
          onPress={() => { closeSheet(); navigation.navigate('FirstOpen', { edit: true }); }}
        />
      ) : null}
    </>
  );

  const sheetFooter = (
    <View style={styles.sheetFoot}>
      <TextButton label="Clear all" onPress={() => { haptics.tap(); clearAll(); }} disabled={!anyFilter} accessibilityLabel="Clear all filters and the search" />
      <PrimaryButton label={showPlacesLabel(visible.length)} onPress={closeSheet} style={{ flex: 1 }} />
    </View>
  );

  const header = (
    <View>
      <View style={styles.topRow}>
        <View style={styles.brand}>
          <RoofH size={26} />
          <Wordmark size={24} />
        </View>
        <View style={styles.topActions}>
          {myId ? (
            <>
              {/* Saved is a stack screen in the three-tab app, opened from here and from Profile. */}
              {/* My enquiries lives in Profile. */}
              <AnimatedPressable style={styles.iconBtn} onPress={() => navigation.navigate('Saved')} accessibilityRole="button" accessibilityLabel="Saved places">
                <Icon name="heart" size={18} color={colors.ink} />
              </AnimatedPressable>
            </>
          ) : (
            <AnimatedPressable style={styles.loginBtn} dimTo={0.55} onPress={() => navigation.navigate('SignInToContinue', { reason: 'login' })} accessibilityRole="button" accessibilityLabel="Log in">
              <Text style={styles.loginText}>Log in</Text>
            </AnimatedPressable>
          )}
        </View>
      </View>
      <Text style={styles.title} accessibilityRole="header">{housingTitle(myUniversity)}</Text>

      <SearchBarRow
        style={{ marginTop: 16 }}
        title={summary.title}
        detail={summary.detail}
        count={filterCount}
        accessibilityLabel={searchA11yLabel(filters, myUniversity)}
        filterAccessibilityLabel={filterButtonA11yLabel(filters)}
        onPressBar={() => openSheet(true)}
        onPressFilters={() => openSheet(false)}
      />

      {loaded && !loadFailed ? (
        <View style={styles.countRow}>
          <Text style={styles.count}>{placesCountLabel(visible.length)} · </Text>
          <AnimatedPressable
            style={styles.sortBtn} dimTo={0.55} onPress={() => setSortOpen((o) => !o)}
            accessibilityRole="button" accessibilityLabel={`Sort: ${sortLabel(sort, myUniversity)}`} accessibilityState={{ expanded: sortOpen }}
          >
            <Text style={styles.sortText}>{sortLabel(sort, myUniversity)}</Text>
            <Icon name="chevron-right" size={12} color={colors.ink} style={{ transform: [{ rotate: sortOpen ? '-90deg' : '90deg' }] }} />
          </AnimatedPressable>
        </View>
      ) : null}
      {sortOpen ? (
        <View style={styles.sortMenu}>
          {SORTS.map((s) => (
            <AnimatedPressable key={s} style={styles.sortItem} onPress={() => { setSort(s); setSortOpen(false); }} accessibilityRole="button" accessibilityState={{ selected: sort === s }}>
              <Text style={[styles.sortItemText, sort === s && { fontFamily: 'HankenGrotesk_700Bold' }]}>{sortLabel(s, myUniversity)}</Text>
              {sort === s ? <Icon name="check" size={16} color={colors.coral} /> : null}
            </AnimatedPressable>
          ))}
        </View>
      ) : null}
    </View>
  );

  const banner = (area: string) => (
    <AnimatedPressable
      style={styles.banner}
      scaleTo={0.99}
      onPress={openCommunity}
      accessibilityRole="link"
      accessibilityLabel={`Not sure about an area? See what students say about ${area} in Community`}
    >
      <View style={styles.bannerIcon}><Icon name="message-circle" size={19} color={colors.mintText} /></View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.bannerTitle}>Not sure about an area?</Text>
        <Text style={styles.bannerSub}>See what students say about {area}</Text>
      </View>
      <Icon name="chevron-right" size={16} color={colors.mintText} />
    </AnimatedPressable>
  );

  const renderCard = ({ item, index }: { item: Residence; index: number }) => {
    const { now, was } = priceInfo(item);
    const isSaved = savedIds.has(item.id);
    const commute = pickCommute(item, myUniversity);
    const each = eachPersonLine(item);
    const home = isWholeHome(item);
    const kindTitle = home && item.bedrooms ? `Whole ${item.bedrooms} bedroom home` : LISTING_TYPE_LABEL[item.listing_type];
    return (
      <>
        {/* The heart is a sibling laid over the card, not a button inside the card's button (invalid on the web,
            where a tap could also open the listing). The card also offers Save / Remove as a screen-reader action. */}
        <View style={styles.cardWrap}>
        <AnimatedPressable
          style={[styles.card, styles.cardFlush]}
          scaleTo={0.99}
          accessibilityRole="button"
          accessibilityLabel={`${item.name}, ${kindTitle} in ${item.area}${now != null ? `, ${formatAed(now)} per month` : ''}${isSaved ? ', saved' : ''}`}
          accessibilityActions={[{ name: 'toggleSave', label: isSaved ? 'Remove from saved' : 'Save' }]}
          onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'toggleSave') toggleSaved(item); }}
          onPress={() => navigation.navigate('ResidenceDetail', { residenceId: item.id })}
        >
          <View style={styles.photoWrap}>
            {item.photo_urls[0] ? (
              <Image source={{ uri: item.photo_urls[0] }} style={[StyleSheet.absoluteFill, { backgroundColor: colors.photo }]} contentFit="cover" transition={200} accessibilityLabel={`Photo of ${item.name}`} />
            ) : (
              <PhotoPlaceholder icon="home" style={StyleSheet.absoluteFill} />
            )}
          </View>
          <View style={styles.cardBody}>
            <TagLine items={[item.is_sample && 'sample', !item.is_sample && item.is_verified && 'verified', isDeal(item) && 'deal', item.bills_included === true && 'bills']} />
            <View style={styles.priceRow}>
              <View style={styles.priceLine}>
                {now != null ? <Text style={styles.price}>{formatAed(now)}</Text> : <Text style={styles.priceMissing}>Price on request</Text>}
                {now != null ? <Text style={styles.per}>{home ? 'per month for the home' : 'per month'}</Text> : null}
                {was != null ? <Text style={styles.was}>{formatAed(was)}</Text> : null}
              </View>
            </View>
            {each ? <Text style={styles.each}>{each}</Text> : null}
            <Text style={styles.name}>{item.name}</Text>
            <Text style={styles.kindSub}>
              {kindTitle} · {item.area}{item.bills_included !== true ? ` · ${billsLine(item).replace(/^Bills/, 'bills')}` : ''}
            </Text>
            {commute ? (
              <View style={styles.metaRow}>
                <Icon name="bus" size={16} color={colors.coral} />
                <Text style={styles.meta}>{commuteText(commute)} to {commute.university}</Text>
              </View>
            ) : null}
          </View>
        </AnimatedPressable>
        <AnimatedPressable
          style={styles.saveBtn} scaleTo={0.92} onPress={() => toggleSaved(item)}
          accessibilityRole="button" accessibilityLabel={isSaved ? `Remove ${item.name} from saved` : `Save ${item.name}`}
          accessibilityState={{ selected: isSaved }}
        >
          <BurstHeart active={isSaved} size={20} color={colors.coral} activeColor={colors.coral} />
        </AnimatedPressable>
        </View>
        {savedTipVisible && savedTipFor === item.id ? (
          <OneTimeTip id="saved" onDismiss={() => dismissTip('saved')} style={styles.savedTip} />
        ) : null}
        {index === 0 ? banner(item.area) : null}
      </>
    );
  };

  let empty: React.ReactNode;
  if (!loaded) {
    empty = (
      <View style={{ marginTop: 4 }} accessibilityLabel="Loading places">
        {[0, 1].map((i) => (
          <View key={i} style={styles.card}>
            <Skeleton style={styles.photoSkeleton} />
            {/* Same rows and line heights as a real card body, so nothing moves when places arrive. */}
            <View style={styles.cardBody}>
              <Skeleton style={{ height: 14, width: '30%', marginVertical: 2 }} />
              <Skeleton style={{ height: 24, width: '55%', marginVertical: 2 }} />
              <Skeleton style={{ height: 16, width: '65%', marginVertical: 2 }} />
              <Skeleton style={{ height: 14, width: '50%', marginVertical: 2 }} />
              <Skeleton style={{ height: 14, width: '60%', marginVertical: 2 }} />
            </View>
          </View>
        ))}
      </View>
    );
  } else if (loadFailed) {
    empty = (
      <StateBlock
        icon="alert-circle" kind="error" title="We could not load the places"
        body="Your connection may have dropped. Try again; nothing you saved has been lost."
        primary={{ label: 'Try again', onPress: () => { setLoaded(false); load(); } }}
      />
    );
  } else if (anyFilter) {
    empty = (
      <StateBlock
        icon="filter" title="No places match these filters"
        body={`Try a higher budget or take a filter off. ${residences.length} ${residences.length === 1 ? 'place is' : 'places are'} listed in all.`}
        primary={{ label: 'Clear filters', onPress: clearAll }}
      />
    );
  } else {
    empty = <StateBlock icon="home" title="No places listed yet" body="We are adding places near the main campuses. Pull down to refresh, or come back in a few days." />;
  }

  const footer = loaded && !loadFailed ? (
    <Pressable style={({ pressed }) => [styles.guideRow, pressed && { opacity: 0.6 }]} onPress={() => navigation.navigate('Guide')} accessibilityRole="link" accessibilityLabel="New to renting in Dubai? Read the guide">
      <Icon name="book-open" size={16} color={colors.coral} />
      <Text style={styles.guideRowText}>New to renting in Dubai? Read the guide</Text>
      <Icon name="chevron-right" size={13} color={colors.inkSoft} />
    </Pressable>
  ) : undefined;

  return (
    <View style={styles.container}>
      <FlatList
        data={loaded && !loadFailed ? visible : []}
        keyExtractor={(item) => item.id}
        renderItem={renderCard}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={footer}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 140, flexGrow: 1 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.coral} />}
      />
      <BottomSheet visible={sheet.open} title="Search and filters" onClose={closeSheet} footer={sheetFooter}>
        {sheetBody}
      </BottomSheet>
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.sand },
    topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 54 },
    brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    topActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    loginBtn: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
    loginText: { fontFamily: 'HankenGrotesk_700Bold', fontSize: 15, color: colors.ink },
    iconBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
    title: { fontFamily: 'SchibstedGrotesk_800ExtraBold', fontSize: 31, lineHeight: 34, letterSpacing: -0.8, color: colors.ink, paddingHorizontal: 20, marginTop: 18 },
    search: {
      flexDirection: 'row', alignItems: 'center', gap: 10, height: 52, paddingHorizontal: 16,
      borderRadius: FIELD_RADIUS, borderWidth: 1.5, borderColor: colors.fieldLine, backgroundColor: colors.white,
    },
    searchInput: { flex: 1, fontFamily: 'HankenGrotesk_500Medium', fontSize: 15, color: colors.ink, height: 50, outlineStyle: 'none' } as never,
    clearBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -10 },
    sheetLabel: { fontFamily: 'HankenGrotesk_700Bold', fontSize: 13, letterSpacing: 0.6, textTransform: 'uppercase', color: colors.inkSoft, marginTop: 18, marginBottom: 6 },
    optionWrap: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 20 },
    sheetFoot: { flexDirection: 'row', alignItems: 'center', gap: 16 },
    countRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, marginTop: 12, minHeight: 44 },
    count: { fontFamily: 'HankenGrotesk_700Bold', fontSize: 14, color: colors.ink },
    sortBtn: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4 },
    sortText: { fontFamily: 'HankenGrotesk_700Bold', fontSize: 14, color: colors.ink },
    sortMenu: { marginHorizontal: 20, marginBottom: 8, backgroundColor: colors.white, borderRadius: FIELD_RADIUS, borderWidth: 1, borderColor: colors.line },
    sortItem: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14 },
    sortItemText: { fontSize: 15, color: colors.ink },
    savedTip: { marginHorizontal: 20, marginTop: -4, marginBottom: 16 },
    card: { backgroundColor: colors.white, borderRadius: CARD_RADIUS, borderWidth: 1, borderColor: colors.line, overflow: 'hidden', marginBottom: 16, marginHorizontal: 20 },
    // The wrap carries the card's outer spacing so the heart can sit over the card as a sibling.
    cardWrap: { marginBottom: 16, marginHorizontal: 20 },
    cardFlush: { marginBottom: 0, marginHorizontal: 0 },
    photoWrap: { height: 178, backgroundColor: colors.photo },
    photoSkeleton: { height: 178, borderRadius: 0 },
    saveBtn: { position: 'absolute', top: 11, right: 11, width: 44, height: 44, borderRadius: 22, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
    cardBody: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 16, gap: 6 },
    priceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    priceLine: { flex: 1, flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 6 },
    price: { fontFamily: 'SchibstedGrotesk_800ExtraBold', fontSize: 24, letterSpacing: -0.5, color: colors.ink },
    priceMissing: { fontFamily: 'SchibstedGrotesk_800ExtraBold', fontSize: 20, letterSpacing: -0.4, color: colors.ink },
    was: { fontSize: 14, color: colors.inkSoft, textDecorationLine: 'line-through', fontVariant: ['tabular-nums'] },
    per: { fontFamily: 'HankenGrotesk_500Medium', fontSize: 14, color: colors.inkSoft },
    each: { fontFamily: 'HankenGrotesk_700Bold', fontSize: 14, color: colors.mintText, fontVariant: ['tabular-nums'] },
    name: { fontFamily: 'HankenGrotesk_700Bold', fontSize: 16, lineHeight: 21, color: colors.ink },
    kindSub: { fontSize: 14, lineHeight: 19, color: colors.inkSoft },
    metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    meta: { flex: 1, fontFamily: 'HankenGrotesk_600SemiBold', fontSize: 14, color: colors.ink },
    banner: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 16, borderRadius: CARD_RADIUS, backgroundColor: colors.mintBg, marginHorizontal: 20, marginBottom: 16 },
    bannerIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
    bannerTitle: { fontFamily: 'HankenGrotesk_700Bold', fontSize: 15, color: colors.mintText },
    bannerSub: { fontFamily: 'HankenGrotesk_500Medium', fontSize: 13, color: colors.mintText },
    guideRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, marginHorizontal: 20 },
    guideRowText: { flex: 1, fontFamily: 'HankenGrotesk_600SemiBold', fontSize: 14, color: colors.ink },
  });
}
