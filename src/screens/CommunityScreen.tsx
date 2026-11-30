import React, { useCallback, useMemo, useState } from 'react';
import { View, StyleSheet, FlatList, RefreshControl } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '@/components/Text';
import Icon, { type IconName } from '@/components/Icon';
import AnimatedPressable from '@/components/AnimatedPressable';
import { StateBlock, TextButton } from '@/components/housing/parts';
import PostCard from '@/components/community/PostCard';
import EventCard, { useGoing } from '@/components/community/EventCard';
import PerkCard, { usePerkCodes } from '@/components/community/PerkCard';
import FindCommunities from '@/components/community/FindCommunities';
import OneTimeTip from '@/components/OneTimeTip';
import { usePostActions } from '@/components/community/usePostActions';
import { useMembership } from '@/components/community/useMembership';
import { useSafetyMenu } from '@/components/community/SafetyMenu';
import { BOLD, Content, PostSkeletons, GUTTER, Pill, SectionLabel, TITLE_FONT } from '@/components/community/ui';
import { BerryGradient, CampusCardSkeleton, DEEP_BERRY, FaceStack } from '@/components/community/campus';
import { useAuth } from '@/lib/AuthContext';
import { useTheme } from '@/lib/ThemeContext';
import { useToast } from '@/lib/ToastContext';
import { useUnreadMessages } from '@/lib/useUnreadMessages';
import { dismissTip, useTipOnOpen } from '@/lib/tipsStore';
import {
  campusStatsLine, communityInitials, eventsCountLine, memberFaces, orderCommunities, perksCountLine,
} from '@/lib/community';
import {
  fetchCommunities, fetchNewCounts, fetchPerks, fetchPosts, fetchUpcomingEvents, type EventRow, type FeedPost, type PerkRow,
} from '@/lib/communityApi';
import type { Community } from '@/types';
import type { ColorTokens } from '@/theme/tokens';
import type { RootStackParamList } from '@/navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;

interface Loaded { owner: string | undefined; communities: Community[]; newCounts: Record<string, number>; failed: boolean }
type Item = { kind: 'post'; post: FeedPost } | { kind: 'event'; event: EventRow } | { kind: 'perk'; perk: PerkRow };

// The Community tab (F18): my communities (my university first), shortcuts, and the latest posts, events and
// a perk from the communities I joined. Keyed by the account so nothing from another account ever shows.
export default function CommunityScreen() {
  const { session } = useAuth();
  return <CommunityHome key={session?.user.id ?? 'signed-out'} />;
}

function CommunityHome() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { session, profile } = useAuth();
  const myId = session?.user.id;
  const myUniversity = profile?.university ?? null;
  const { colors } = useTheme();
  const { showToast } = useToast();
  const s = useMemo(() => styles(colors), [colors]);
  const hasUnread = useUnreadMessages();
  // One-time tip, the first time this tab is shown on this phone.
  const showTip = useTipOnOpen('community', true);

  const [data, setData] = useState<Loaded | null>(null);
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [perks, setPerks] = useState<PerkRow[]>([]);
  const [view, setView] = useState<'latest' | 'events'>('latest');
  const [findOpen, setFindOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const membership = useMembership();
  const { joinedIds, load: loadMembership } = membership;

  const load = useCallback(async () => {
    try {
      const [communities, ids] = await Promise.all([fetchCommunities(), loadMembership()]);
      const [feed, upcoming, perkRows, newCounts] = await Promise.all([
        fetchPosts(myId, [...ids]),
        fetchUpcomingEvents(null, 30).then((rows) => rows.filter((e) => !e.community_id || ids.has(e.community_id))),
        fetchPerks().catch(() => [] as PerkRow[]),
        fetchNewCounts(communities.filter((c) => ids.has(c.id) || (!!myUniversity && c.related_university === myUniversity)).map((c) => c.id)),
      ]);
      setPosts(feed);
      setEvents(upcoming);
      setPerks(perkRows);
      setData({ owner: myId, communities, newCounts, failed: false });
    } catch {
      setData({ owner: myId, communities: [], newCounts: {}, failed: true });
    }
  }, [myId, myUniversity, loadMembership]);

  useFocusEffect(useCallback(() => { load(); }, [load]));
  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const actions = usePostActions(setPosts);
  const going = useGoing(setEvents);
  const perkCodes = usePerkCodes();
  const eventMenu = useSafetyMenu();

  const current = data && data.owner === myId ? data : null;
  const order = useMemo(
    () => (current && joinedIds ? orderCommunities(current.communities, myUniversity, joinedIds) : null),
    [current, joinedIds, myUniversity],
  );

  const join = async (c: Community) => { await membership.join(c); load(); };
  const openCommunity = (c: Community) => { setFindOpen(false); navigation.navigate('CommunityDetail', { communityId: c.id }); };
  const writePost = () => {
    if (!joinedIds?.size) { showToast('Join a community first, then you can post in it.'); setFindOpen(true); return; }
    const uniJoined = order?.uni && joinedIds.has(order.uni.id) ? order.uni.id : undefined;
    navigation.navigate('CreatePost', uniJoined ? { communityId: uniJoined } : undefined);
  };

  // One calm row (52 to 56 px): a small coloured icon, the label, a soft count where we know it, a chevron.
  const listRow = (o: {
    key: string; label: string; onPress: () => void; icon?: IconName; iconColor?: string; badge?: string;
    count?: string | null; open?: boolean; a11y?: string;
  }) => (
    <AnimatedPressable
      key={o.key} onPress={o.onPress} dimTo={0.55} scaleTo={0.99} style={s.row}
      accessibilityRole="button" accessibilityLabel={o.a11y ?? [o.label, o.count].filter(Boolean).join(', ')}
      accessibilityState={o.open === undefined ? undefined : { expanded: o.open }}
    >
      {o.badge ? (
        <View style={s.rowBadge}><Text style={s.rowBadgeText} allowFontScaling={false}>{o.badge}</Text></View>
      ) : o.icon ? <Icon name={o.icon} size={20} color={o.iconColor} /> : null}
      <Text style={s.rowLabel} numberOfLines={1}>{o.label}</Text>
      {o.count ? <Text style={s.rowCount} numberOfLines={1}>{o.count}</Text> : null}
      <Icon name="chevron-right" size={16} color={colors.inkSoft} style={o.open ? { transform: [{ rotate: '90deg' }] } : undefined} />
    </AnimatedPressable>
  );

  // The campus card: the student's university as one rich berry card (design/handoff/CommunityPremium.dc.html).
  const campusCard = (c: Community) => {
    const joined = !!joinedIds?.has(c.id);
    const joining = membership.joiningId === c.id;
    const faces = memberFaces(posts, c.id);
    const stats = campusStatsLine(c.member_count, current?.newCounts[c.id]);
    return (
      <View style={s.campusWrap}>
        <AnimatedPressable
          onPress={() => openCommunity(c)} scaleTo={0.98}
          accessibilityRole="button" accessibilityLabel={`${c.name}, your university.${stats ? ` ${stats}.` : ''} Opens the community.`}
        >
          <BerryGradient style={s.campus}>
            <View style={s.campusTop}><Text style={s.campusLabel}>YOUR UNIVERSITY</Text></View>
            <Text style={s.campusName} numberOfLines={3}>{c.name}</Text>
            {faces.length || stats ? (
              <View style={s.campusMeta}>
                <FaceStack names={faces} more={(c.member_count ?? 0) > faces.length} />
                {stats ? <Text style={s.campusStats}>{stats}</Text> : null}
              </View>
            ) : null}
          </BerryGradient>
        </AnimatedPressable>
        {joined ? (
          // A label, not a leave button: leaving stays on the community page, so a tap here never leaves by accident.
          <View style={[s.campusJoin, s.joinedTag]} pointerEvents="none">
            <Icon name="check" size={14} color={colors.mintText} />
            <Text style={s.joinedText}>Joined</Text>
          </View>
        ) : (
          <Pill
            label={joining ? 'Joining…' : 'Join'} tone="onBerry" onPress={() => join(c)} disabled={joining || !joinedIds}
            accessibilityLabel={`Join ${c.name}`} style={s.campusJoin}
          />
        )}
      </View>
    );
  };

  const uni = order?.uni ?? null;
  const otherJoined = order ? order.mine.filter((c) => c.id !== uni?.id) : [];
  const eventsCount = eventsCountLine(events.map((e) => e.event_date));
  const perksCount = perksCountLine(perks.length);

  const header = (
    <Content>
      <View style={[s.top, { paddingTop: insets.top + 12 }]}>
        <Text style={s.title} accessibilityRole="header">Community</Text>
        <TextButton label="New post" onPress={writePost} accessibilityLabel="Write a post" />
        <AnimatedPressable
          onPress={() => navigation.navigate('Inbox')} scaleTo={0.92}
          style={s.roundBtn} accessibilityRole="button" accessibilityLabel="Messages"
          accessibilityHint={hasUnread ? 'You have unread messages' : undefined}
        >
          <Icon name="message-circle" size={20} color={colors.ink} />
          {hasUnread ? <View style={s.dot} /> : null}
        </AnimatedPressable>
      </View>

      {showTip ? <OneTimeTip id="community" onDismiss={() => dismissTip('community')} style={s.tip} /> : null}

      <View style={{ marginTop: 18 }}>
        {!order ? (current?.failed ? null : <CampusCardSkeleton />) : (
          <>
            {uni ? campusCard(uni) : null}
            {otherJoined.length ? (
              <View style={[s.list, { marginTop: uni ? 14 : 0 }]}>
                {otherJoined.map((c) => {
                  const n = current?.newCounts[c.id] ?? 0;
                  return listRow({ key: c.id, label: c.name, badge: communityInitials(c.name), count: n ? `${n} new` : null, onPress: () => openCommunity(c) });
                })}
              </View>
            ) : null}
            <TextButton
              label={uni || otherJoined.length ? 'Find more communities' : 'Find your university'} icon="search"
              onPress={() => setFindOpen(true)} style={s.findLink}
            />
          </>
        )}
      </View>

      <View style={[s.list, { marginTop: 10 }]}>
        {listRow({ key: 'housemates', label: 'Housemates', icon: 'users', iconColor: colors.mintText, onPress: () => navigation.navigate('HousemateBoard') })}
        {listRow({
          key: 'events', label: 'Events', icon: 'calendar', iconColor: colors.coralFill, count: eventsCount, open: view === 'events',
          onPress: () => setView((v) => (v === 'events' ? 'latest' : 'events')),
          a11y: [view === 'events' ? 'Events, showing upcoming events' : 'Events, show upcoming events', eventsCount].filter(Boolean).join(', '),
        })}
        {listRow({ key: 'perks', label: 'Perks', icon: 'gift', iconColor: colors.dealText, count: perksCount, onPress: () => navigation.navigate('Perks') })}
      </View>

      <SectionLabel style={{ marginTop: 26 }}>{view === 'events' ? 'Upcoming events' : 'Latest from your communities'}</SectionLabel>
    </Content>
  );

  // Latest: posts, with the next event after the first post and a perk after the third (handoff design).
  const items: Item[] = [];
  if (view === 'events') {
    events.forEach((e) => items.push({ kind: 'event', event: e }));
  } else {
    posts.forEach((p, i) => {
      items.push({ kind: 'post', post: p });
      if (i === 0 && events[0]) items.push({ kind: 'event', event: events[0] });
      if (i === 2 && perks[0]) items.push({ kind: 'perk', perk: perks[0] });
    });
    if (posts.length === 0 && events[0]) items.push({ kind: 'event', event: events[0] });
    if (posts.length < 3 && perks[0]) items.push({ kind: 'perk', perk: perks[0] });
  }

  let empty: React.ReactNode = null;
  if (!current) empty = <PostSkeletons count={3} />;
  else if (current.failed) {
    empty = <StateBlock icon="alert-circle" kind="error" title="We could not load Community" body="Your connection may have dropped. Try again."
      primary={{ label: 'Try again', onPress: () => { setData(null); load(); } }} />;
  } else if (view === 'events') {
    if (!events.length) empty = <StateBlock icon="calendar" title="No events coming up" body="When the team adds an event for students, it shows up here." />;
  } else if (!joinedIds?.size) {
    empty = <StateBlock icon="users" title="Join your first community" body="Communities are where students ask about areas, find housemates and share tips."
      primary={{ label: order?.uni ? 'Open your university' : 'Find your university', onPress: () => (order?.uni ? openCommunity(order.uni) : setFindOpen(true)) }} />;
  }
  const noPostsYet = !!current && !current.failed && view === 'latest' && !!joinedIds?.size && posts.length === 0;

  return (
    <View style={s.container}>
      <FlatList
        data={current && !current.failed && !empty ? items : []}
        keyExtractor={(it) => (it.kind === 'post' ? `p-${it.post.id}` : it.kind === 'event' ? `e-${it.event.id}` : `k-${it.perk.id}`)}
        ListHeaderComponent={header}
        ListEmptyComponent={empty ? <Content>{empty}</Content> : undefined}
        ListFooterComponent={noPostsYet ? (
          <Content><StateBlock icon="message-circle" title="No posts yet" body="Ask the first question in one of your communities." primary={{ label: 'Write a post', onPress: writePost }} /></Content>
        ) : undefined}
        renderItem={({ item }) => (
          <Content>
            {item.kind === 'post' ? (
              <PostCard post={item.post} myId={myId} onLike={actions.onLike} onMenu={actions.onMenu} showCommunity />
            ) : item.kind === 'event' ? (
              <EventCard
                event={item.event} going={going.going.has(item.event.id)} onToggle={() => going.toggle(item.event)}
                onMenu={() => eventMenu.open({ type: 'event', id: item.event.id })}
              />
            ) : (
              <PerkCard perk={item.perk} code={perkCodes.codes[item.perk.id]} loading={perkCodes.busy === item.perk.id} onGetCode={() => perkCodes.getCode(item.perk.id)} />
            )}
          </Content>
        )}
        contentContainerStyle={{ paddingBottom: insets.bottom + 120 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.coral} />}
      />
      <FindCommunities
        visible={findOpen} onClose={() => setFindOpen(false)} communities={order?.more ?? []} joinedIds={joinedIds ?? new Set()}
        joiningId={membership.joiningId} onJoin={join} onOpen={openCommunity}
      />
      {actions.menus}
      {eventMenu.element}
    </View>
  );
}

function styles(colors: ColorTokens) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.sand },
    top: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: GUTTER },
    title: { flex: 1, fontFamily: TITLE_FONT, fontSize: 31, letterSpacing: -0.8, color: colors.ink },
    roundBtn: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.fieldLine, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
    dot: { position: 'absolute', top: 8, right: 9, width: 11, height: 11, borderRadius: 6, backgroundColor: colors.coralFill, borderWidth: 2, borderColor: colors.white },
    tip: { marginHorizontal: GUTTER, marginTop: 14 },
    // The campus card. The shadow sits on the wrapper so the rounded gradient can clip cleanly.
    campusWrap: {
      marginHorizontal: GUTTER, borderRadius: 24,
      shadowColor: DEEP_BERRY, shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 10 }, elevation: 6,
    },
    campus: { borderRadius: 24, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 18, gap: 12, overflow: 'hidden' },
    // As tall as the Join button beside it, so the name always starts below the button.
    campusTop: { minHeight: 44, justifyContent: 'center', paddingRight: 100 },
    campusLabel: { fontFamily: BOLD, fontSize: 12, letterSpacing: 0.6, color: '#FFFFFF', opacity: 0.85 },
    campusName: { fontFamily: TITLE_FONT, fontSize: 22, lineHeight: 26, letterSpacing: -0.4, color: '#FFFFFF' },
    campusMeta: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
    campusStats: { flexShrink: 1, fontFamily: 'HankenGrotesk_600SemiBold', fontSize: 13, lineHeight: 18, color: '#FFFFFF' },
    campusJoin: { position: 'absolute', top: 12, right: 14 },
    joinedTag: { height: 36, marginTop: 4, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.mintBg, flexDirection: 'row', alignItems: 'center', gap: 6 },
    joinedText: { fontFamily: BOLD, fontSize: 14, color: colors.mintText },
    findLink: { marginHorizontal: GUTTER, marginTop: 6 },
    // Calm list rows: 1 px line between them and around the group, no coloured tiles.
    list: { marginHorizontal: GUTTER, borderBottomWidth: 1, borderBottomColor: colors.line },
    row: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, borderTopColor: colors.line, paddingVertical: 6 },
    rowBadge: { width: 28, height: 28, borderRadius: 9, backgroundColor: colors.coralSoft, alignItems: 'center', justifyContent: 'center' },
    rowBadgeText: { fontFamily: BOLD, fontSize: 11, color: colors.coral },
    rowLabel: { flex: 1, fontFamily: BOLD, fontSize: 15, color: colors.ink },
    rowCount: { fontFamily: 'HankenGrotesk_600SemiBold', fontSize: 13, color: colors.inkSoft, maxWidth: '40%' },
  });
}
