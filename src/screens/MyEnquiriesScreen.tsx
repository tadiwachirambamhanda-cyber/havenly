import { myGroupIds } from '@/lib/groupEnquiryApi';
import { ENQUIRY_SHARED_COLUMNS } from '@/lib/dbColumns';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View, StyleSheet, FlatList, RefreshControl } from 'react-native';
import { Text } from '@/components/Text';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import PhotoPlaceholder from '@/components/PhotoPlaceholder';
import Icon from '@/components/Icon';
import Skeleton from '@/components/Skeleton';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/AuthContext';
import { useTheme } from '@/lib/ThemeContext';
import { ENQUIRY_STATUS_LABEL, formatAed } from '@/lib/housing';
import { timeAgo } from '@/utils/timeAgo';
import AnimatedPressable from '@/components/AnimatedPressable';
import { StaggerItem, useFirstLoadStagger } from '@/components/Stagger';
import BackButton from '@/components/BackButton';
import { CARD_RADIUS, StateBlock } from '@/components/housing/parts';
import { barPriceNote, priceInfo } from '@/components/housing/listingModel';
import {
  enquiriesCountLabel, enquiryKindLabel, enquiryProgress, enquiryProgressA11y, type EnquiryProgress, type ProgressStep,
} from '@/components/housing/enquiryProgress';
import type { ColorTokens } from '@/theme/tokens';
import type { EnquiryStatus, HousingEnquiry, Residence } from '@/types';
import type { RootStackParamList } from '@/navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const THUMB = 56;

interface Loaded {
  owner: string | undefined;
  rows: HousingEnquiry[];
  places: Record<string, Residence>;
  failed: boolean;
}

// "AED 2,600 per month · bills in", the line the enquiry page shows, or null when the price is not known.
function priceLine(r: Residence | undefined): string | null {
  if (!r) return null;
  const { now } = priceInfo(r);
  return now != null ? `${formatAed(now)} ${barPriceNote(r)}` : null;
}

// My enquiries as cards that say where each enquiry is, in the same three steps the "Enquiry sent" page
// promised (design/handoff/EnquiryPremium.dc.html), on the Saved shortlist's card look.
export default function MyEnquiriesScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const myId = session?.user.id;

  // The loaded list is tagged with the account it was loaded for, and only the newest load may write it,
  // so a slow load that finishes after the account changed never shows one person's enquiries to another.
  const [data, setData] = useState<Loaded | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const latest = useRef(0);
  const current = data && data.owner === myId ? data : null;
  const loaded = current !== null;
  const enquiries = current?.rows ?? [];
  const places = current?.places ?? {};
  const failed = current?.failed ?? false;
  // Cards come in one after another on the first load only.
  const enter = useFirstLoadStagger(loaded && !failed);

  const load = useCallback(async () => {
    const ticket = ++latest.current;
    const commit = (next: Loaded) => { if (ticket === latest.current) setData(next); };
    if (!myId) { commit({ owner: myId, rows: [], places: {}, failed: false }); return; }
    try {
      // Mine, plus the enquiries my groups sent. Only the shared columns (place, dates, status): a group never
      // reads the organiser's phone, message or budget.
      const groupIds = await myGroupIds(myId);
      const { data: rows, error } = await supabase.from('housing_enquiries')
        .select(`${ENQUIRY_SHARED_COLUMNS}, residence:residences(id, name, area, photo_urls, provider_name), room_type:room_types(id, name, price_aed, billing_period)`)
        .or(groupIds.length > 0 ? `user_id.eq.${myId},group_id.in.(${groupIds.join(',')})` : `user_id.eq.${myId}`)
        .order('created_at', { ascending: false });
      if (error) throw error;
      const list = (rows as unknown as HousingEnquiry[]) ?? [];
      // The places' prices, read the way Saved reads them. Extra information only: if this fails, the
      // cards still show, just without a price line.
      let byId: Record<string, Residence> = {};
      const ids = [...new Set(list.map((e) => e.residence_id))];
      if (ids.length > 0) {
        try {
          const res = await supabase.from('residences').select('*, room_types(*)').in('id', ids);
          if (!res.error) byId = Object.fromEntries(((res.data as Residence[]) ?? []).map((r) => [r.id, r]));
        } catch {
          byId = {};
        }
      }
      commit({ owner: myId, rows: list, places: byId, failed: false });
    } catch {
      commit({ owner: myId, rows: [], places: {}, failed: true });
    }
  }, [myId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const statusTone = (status: EnquiryStatus) => {
    if (status === 'signed') return { bg: colors.mintBg, fg: colors.mintText };
    if (status === 'lost') return { bg: colors.sandDeep, fg: colors.inkBody };
    if (status === 'new') return { bg: colors.tintBg, fg: colors.tintText };
    return { bg: colors.dealBg, fg: colors.dealText };
  };

  const header = (
    <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
      <BackButton style={styles.back}>
        <Icon name="arrow-left" size={18} color={colors.ink} />
      </BackButton>
      <Text style={styles.title} accessibilityRole="header">My enquiries</Text>
      {loaded && !failed ? <Text style={styles.count}>{enquiriesCountLabel(enquiries.length)}</Text> : null}
    </View>
  );

  const dot = (step: ProgressStep, n: number) => {
    if (step.state === 'done') {
      return <View style={[styles.dot, { backgroundColor: colors.mintFill }]}><Icon name="check" size={11} color={colors.mintOn} /></View>;
    }
    const isCurrent = step.state === 'current';
    return (
      <View style={[styles.dot, { backgroundColor: isCurrent ? colors.coralSoft : colors.tintBg }]}>
        <Text style={[styles.dotText, { color: isCurrent ? colors.coral : colors.inkSoft }]}>{n}</Text>
      </View>
    );
  };

  const progressView = (p: EnquiryProgress) => {
    if (p.kind === 'final') {
      const good = p.tone === 'good';
      const color = good ? colors.mintText : colors.inkSoft;
      return (
        <View style={styles.finalLine}>
          <Icon name={good ? 'check-circle' : 'x'} size={16} color={color} />
          <Text style={[styles.finalText, { color }]}>{p.text}</Text>
        </View>
      );
    }
    const last = p.steps.length - 1;
    return (
      <View style={styles.steps}>
        {p.steps.map((step, i) => {
          // Each step draws half the track on each side of its dot: mint up to the furthest done step.
          const leftDone = step.state === 'done';
          const rightDone = i < last && p.steps[i + 1].state === 'done';
          return (
            <View key={i} style={styles.step}>
              <View style={styles.track}>
                <View style={[styles.half, i === 0 ? styles.hidden : { backgroundColor: leftDone ? colors.mintFill : colors.line }]} />
                {dot(step, i + 1)}
                <View style={[styles.half, i === last ? styles.hidden : { backgroundColor: rightDone ? colors.mintFill : colors.line }]} />
              </View>
              <Text style={[styles.stepText, step.state === 'upcoming' && { color: colors.inkSoft }]} numberOfLines={2}>{step.label}</Text>
            </View>
          );
        })}
      </View>
    );
  };

  if (!loaded) {
    return (
      <View style={styles.container} accessibilityLabel="Loading your enquiries">
        {header}
        {[0, 1, 2].map((i) => (
          <View key={i} style={styles.card}>
            <View style={styles.top}>
              <Skeleton style={{ width: THUMB, height: THUMB, borderRadius: 14 }} />
              <View style={{ flex: 1, gap: 7 }}>
                <Skeleton style={{ height: 17, width: '60%' }} />
                <Skeleton style={{ height: 14, width: '45%' }} />
                <Skeleton style={{ height: 13, width: '70%' }} />
              </View>
            </View>
            <Skeleton style={{ height: 40, marginTop: 14, borderRadius: 12 }} />
          </View>
        ))}
      </View>
    );
  }
  if (failed) {
    return (
      <View style={styles.container}>
        {header}
        <StateBlock icon="alert-circle" kind="error" title="We could not load your enquiries" body="Your connection may have dropped. Try again."
          primary={{ label: 'Try again', onPress: () => { setData(null); load(); } }} />
      </View>
    );
  }

  const renderItem = ({ item, index }: { item: HousingEnquiry; index: number }) => {
    const tone = statusTone(item.status);
    const photo = item.residence?.photo_urls?.[0];
    const name = item.residence?.name ?? 'Residence';
    const price = priceLine(places[item.residence_id]);
    const progress = enquiryProgress(item.status);
    const status = ENQUIRY_STATUS_LABEL[item.status] ?? String(item.status);
    const kind = enquiryKindLabel(item.kind);
    const when = timeAgo(item.created_at);
    const label = [
      name,
      `${kind}, ${when}`,
      price,
      `Status: ${status}`,
      item.group_id ? 'Group enquiry' : null,
      enquiryProgressA11y(progress),
    ].filter(Boolean).join('. ');
    return (
      <StaggerItem entering={enter(index)}>
      <AnimatedPressable
        style={styles.card}
        scaleTo={0.99}
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => item.residence && navigation.navigate('ResidenceDetail', { residenceId: item.residence.id })}
      >
        <View style={styles.top}>
          {photo ? (
            <Image source={{ uri: photo }} style={[styles.thumb, { backgroundColor: colors.photo }]} contentFit="cover" transition={200} />
          ) : (
            <PhotoPlaceholder icon="home" style={styles.thumb} />
          )}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.name} numberOfLines={1}>{name}</Text>
            <Text style={styles.meta} numberOfLines={1}>{kind} · {when}</Text>
            {price ? <Text style={styles.price} numberOfLines={1}>{price}</Text> : null}
            <View style={styles.chips}>
              <View style={[styles.statusPill, { backgroundColor: tone.bg }]}>
                <Text style={[styles.statusText, { color: tone.fg }]}>{status}</Text>
              </View>
              {item.group_id ? <View style={styles.groupChip}><Text style={styles.groupChipText}>Group</Text></View> : null}
            </View>
          </View>
        </View>
        <View style={styles.progress}>{progressView(progress)}</View>
      </AnimatedPressable>
      </StaggerItem>
    );
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={enquiries}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={header}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24, flexGrow: 1 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.coral} />}
        ListEmptyComponent={
          <StateBlock icon="clipboard" title="No enquiries yet" body="Open a place and tap Enquire or book a viewing. Your enquiries and their progress show up here."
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
    card: { backgroundColor: colors.white, borderRadius: CARD_RADIUS, borderWidth: 1, borderColor: colors.line, marginHorizontal: 20, marginBottom: 12, padding: 14 },
    top: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
    thumb: { width: THUMB, height: THUMB, borderRadius: 14, overflow: 'hidden' },
    name: { fontFamily: 'SchibstedGrotesk_800ExtraBold', fontSize: 16, lineHeight: 21, letterSpacing: -0.2, color: colors.ink },
    meta: { fontSize: 13, lineHeight: 18, color: colors.inkSoft, marginTop: 1 },
    price: { fontFamily: 'HankenGrotesk_600SemiBold', fontSize: 13, lineHeight: 18, color: colors.inkBody, marginTop: 1 },
    chips: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 7 },
    statusPill: { paddingHorizontal: 8, minHeight: 24, justifyContent: 'center', borderRadius: 6 },
    statusText: { fontSize: 12, fontWeight: '700' },
    groupChip: { backgroundColor: colors.sandDeep, borderRadius: 6, paddingHorizontal: 8, minHeight: 24, justifyContent: 'center' },
    groupChipText: { fontSize: 12, lineHeight: 16, fontWeight: '700', color: colors.inkBody },
    progress: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.line },
    steps: { flexDirection: 'row', alignItems: 'flex-start' },
    step: { flex: 1, alignItems: 'center', gap: 6 },
    track: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' },
    half: { flex: 1, height: 2 },
    hidden: { backgroundColor: 'transparent' },
    dot: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
    dotText: { fontFamily: 'HankenGrotesk_800ExtraBold', fontSize: 12, lineHeight: 16 },
    stepText: { fontFamily: 'HankenGrotesk_600SemiBold', fontSize: 12, lineHeight: 16, color: colors.ink, textAlign: 'center', paddingHorizontal: 2 },
    finalLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    finalText: { flexShrink: 1, fontFamily: 'HankenGrotesk_700Bold', fontSize: 14, lineHeight: 19 },
  });
}
