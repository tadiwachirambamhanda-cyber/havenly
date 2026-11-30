import { HOUSING_NOTIFICATION_TYPES } from '@/lib/notificationTypes';
import React, { memo, useCallback, useMemo, useState } from 'react';
import { View, StyleSheet, ScrollView, SectionList, RefreshControl } from 'react-native';
import { Text } from '@/components/Text';
import AnimatedPressable from '@/components/AnimatedPressable';
import { StaggerItem, useFirstLoadStagger } from '@/components/Stagger';
import ScreenHeader from '@/components/ScreenHeader';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Icon, { type IconName } from '@/components/Icon';
import { ArrowDownIcon } from '@/components/housing/arrowDownIcon';
import { CONTENT_MAX, Content } from '@/components/community/ui';
import { RowCardItem, RowCardLabel, RowCardSkeleton } from '@/components/messages/RowCard';
import { rowCardEdges } from '@/components/messages/rowCardEdges';
import { groupNotifications, notificationParts, notificationTone, partsText, type NotificationTone } from '@/components/messages/notificationModel';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/AuthContext';
import { useTheme } from '@/lib/ThemeContext';
import type { ColorTokens } from '@/theme/tokens';
import EmptyState from '@/components/EmptyState';
import { timeAgo } from '@/utils/timeAgo';
import type { Notification } from '@/types';
import type { RootStackParamList } from '@/navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;
// place_title is resolved client-side after the initial fetch (ping-only —
// see load()), since check_ins.place_id can point at either offers or
// events and there's no single join that covers both.
type Row = Notification & { place_title?: string };

const ICON_BY_TYPE: Record<Notification['type'], IconName> = {
  follow: 'user-plus',
  like: 'heart',
  comment: 'message-circle',
  ping: 'hand-waving',
  enquiry_new: 'key',
  enquiry_status: 'key',
  new_place: 'home',
  price_drop: 'tag',
};

function toneColors(tone: NotificationTone, colors: ColorTokens): { bg: string; fg: string } {
  if (tone === 'priceDrop' || tone === 'community') return { bg: colors.mintBg, fg: colors.mintText };
  return { bg: colors.coralSoft, fg: colors.coral };
}

export default function NotificationsScreen() {
  const navigation = useNavigation<Nav>();
  const { session } = useAuth();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const myId = session?.user.id;

  const [rows, setRows] = useState<Row[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // Rows come in one after another on the first load only.
  const enter = useFirstLoadStagger(loaded && rows.length > 0);

  const load = useCallback(async () => {
    if (!myId) return;
    const { data, error } = await supabase.from('notifications')
      .select('*, actor:profiles!notifications_actor_id_fkey(*), post:posts(id, title, image_url), check_in:check_ins(id, place_type, place_id), enquiry:housing_enquiries(id, kind, residence:residences(id, name)), residence:residences(id, name)')
      .eq('recipient_id', myId)
      // Housing only: follow, like, comment and ping notifications are archived (tag archive/social-v1).
      .in('type', [...HOUSING_NOTIFICATION_TYPES])
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) {
      // Keep what is on screen; say it could not refresh instead of showing an empty list.
      setFailed(true);
      setLoaded(true);
      return;
    }
    const notifs = (data as unknown as Notification[]) ?? [];

    setFailed(false);
    setRows(notifs);
    setLoaded(true);

    // Snapshot each row's real is_read state into local state above before
    // this, so unread rows still show under "NEW" for this viewing —
    // marking them read here only affects the badge and the *next* visit.
    const unreadIds = notifs.filter((n) => !n.is_read).map((n) => n.id);
    if (unreadIds.length) {
      await supabase.from('notifications').update({ is_read: true }).in('id', unreadIds);
    }
  }, [myId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const openNotification = useCallback((n: Row) => {
    if (n.type === 'enquiry_new' && n.enquiry_id) {
      navigation.navigate('AdminEnquiry', { enquiryId: n.enquiry_id });
    } else if (n.type === 'enquiry_status') {
      navigation.navigate('MyEnquiries');
    } else if ((n.type === 'new_place' || n.type === 'price_drop') && n.residence_id) {
      // A listing hidden since opens the page's own "no longer listed" message.
      navigation.navigate('ResidenceDetail', { residenceId: n.residence_id });
    }
  }, [navigation]);

  const groups = useMemo(() => groupNotifications(rows), [rows]);
  // Each row's place in the whole list (across the NEW and EARLIER cards), for the stagger.
  const order = useMemo(() => new Map(groups.flatMap((g) => g.data).map((r, i) => [r.id, i])), [groups]);

  const refreshControl = <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.coral} />;

  // Loading, error and empty: a plain scroll view (pull-to-refresh still works), as before.
  if (!loaded || rows.length === 0) {
    return (
      <View style={styles.container}>
        <ScreenHeader title="Notifications" />
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40, flexGrow: 1 }} refreshControl={refreshControl}>
          <Content style={{ flexGrow: 1 }}>
            {!loaded ? (
              <View accessibilityLabel="Loading notifications"><RowCardSkeleton count={6} /></View>
            ) : failed ? (
              <EmptyState icon="alert-circle" text="We could not load your notifications. Your connection may have dropped." action={{ label: 'Try again', onPress: () => { setLoaded(false); load(); } }} />
            ) : (
              <EmptyState icon="bell" text="No notifications yet. We will let you know here when an enquiry moves on, or when a place matching your alerts is listed or drops its price." />
            )}
          </Content>
        </ScrollView>
      </View>
    );
  }

  // The rows: only the ones near the screen are drawn. Each row is its own slice of the white card.
  return (
    <View style={styles.container}>
      <ScreenHeader title="Notifications" />
      <SectionList
        sections={groups}
        keyExtractor={(item) => item.id}
        stickySectionHeadersEnabled={false}
        // The same 720 px column as <Content>, plus the 20 px gutters on each side.
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40, flexGrow: 1, width: '100%', maxWidth: CONTENT_MAX + 40, alignSelf: 'center' }}
        refreshControl={refreshControl}
        initialNumToRender={12}
        maxToRenderPerBatch={10}
        windowSize={7}
        renderSectionHeader={({ section }) => <RowCardLabel>{section.title}</RowCardLabel>}
        renderItem={({ item, index, section }) => {
          const { first, last } = rowCardEdges(index, section.data.length);
          return (
            <NotificationRow
              item={item}
              first={first}
              last={last}
              staggerIndex={order.get(item.id) ?? 0}
              enter={enter}
              onOpen={openNotification}
              styles={styles}
              colors={colors}
            />
          );
        }}
      />
    </View>
  );
}

type Styles = ReturnType<typeof createStyles>;

const NotificationRow = memo(function NotificationRow({ item, first, last, staggerIndex, enter, onOpen, styles, colors }: {
  item: Row;
  first: boolean;
  last: boolean;
  // The index and the stagger function, not a ready-made animation, so memo can skip rows that did not change.
  staggerIndex: number;
  enter: ReturnType<typeof useFirstLoadStagger>;
  onOpen: (n: Row) => void;
  styles: Styles;
  colors: ColorTokens;
}) {
  const parts = notificationParts(item);
  const time = timeAgo(item.created_at);
  const tone = toneColors(notificationTone(item.type), colors);
  return (
    <RowCardItem first={first} last={last}>
      <StaggerItem entering={enter(staggerIndex)} style={!first && styles.divider}>
      <AnimatedPressable
        style={styles.row}
        onPress={() => onOpen(item)}
        dimTo={0.55}
        scaleTo={0.99}
        accessibilityRole="button"
        accessibilityLabel={`${partsText(parts)}, ${time}${item.is_read ? '' : ', new'}`}
      >
        <View style={[styles.iconCircle, { backgroundColor: tone.bg }]}>
          {item.type === 'price_drop'
            ? <ArrowDownIcon size={18} color={tone.fg} weight="bold" />
            : <Icon name={ICON_BY_TYPE[item.type]} size={18} color={tone.fg} />}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.message} numberOfLines={3}>
            {parts.map((p, i) => (p.bold ? <Text key={i} style={styles.bold}>{p.text}</Text> : p.text))}
          </Text>
          <Text style={styles.time}>{time}</Text>
        </View>
        {item.is_read ? null : <View style={styles.dot} />}
      </AnimatedPressable>
      </StaggerItem>
    </RowCardItem>
  );
});

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.sand },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingHorizontal: 16, paddingVertical: 12 },
  divider: { borderTopWidth: 1, borderTopColor: colors.line },
  iconCircle: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  message: { fontSize: 15, lineHeight: 21, color: colors.ink },
  bold: { fontFamily: 'HankenGrotesk_700Bold' },
  time: { fontSize: 13, color: colors.inkSoft, marginTop: 2 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.coralFill },
  });
}
