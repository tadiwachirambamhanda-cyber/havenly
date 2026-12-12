import { fetchMyGroups, type MyGroupRow } from '@/lib/groupEnquiryApi';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View, StyleSheet, ScrollView, Pressable, RefreshControl, ActivityIndicator } from 'react-native';
import { Text } from '@/components/Text';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import Icon from '@/components/Icon';
import ActionSheet from '@/components/ActionSheet';
import AnimatedPressable from '@/components/AnimatedPressable';
import Skeleton from '@/components/Skeleton';
import { SecondaryButton } from '@/components/housing/parts';
import { BerryGradient, DEEP_BERRY } from '@/components/community/campus';
import { ListGroup, ListRow } from '@/components/community/ListRow';
import { BOLD, Content, GUTTER, Pill, SectionLabel, TITLE_FONT } from '@/components/community/ui';
import { supabase } from '@/lib/supabase';
import { PROFILE_COLUMNS } from '@/lib/dbColumns';
import { useAuth } from '@/lib/AuthContext';
import { useTheme } from '@/lib/ThemeContext';
import { useToast } from '@/lib/ToastContext';
import { useUnreadNotifications } from '@/lib/useUnreadNotifications';
import { deleteOwnAccount } from '@/lib/account';
import { preferenceSummary } from '@/lib/profilePrefs';
import { KIND_LABEL } from '@/lib/firstOpen';
import { useAccountKind } from '@/lib/firstOpenStore';
import { alertsLine, enquiriesLine, groupsLine, savedLine } from '@/lib/communityProfile';
import { lightColors, type ColorTokens } from '@/theme/tokens';
import type { EnquiryStatus, Profile } from '@/types';
import type { RootStackParamList } from '@/navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;

// Enquiries a student is still waiting on or talking about; signed and closed ones are done.
const OPEN_STATUSES: EnquiryStatus[] = ['new', 'contacted', 'viewing_booked'];

interface Loaded {
  owner: string;
  profile: Profile | null;
  // Counts for the rows; null when that count could not be loaded (the row then shows no count).
  openEnquiries: number | null;
  unreadReplies: number | null;
  savedCount: number | null;
  groups: MyGroupRow[];
}

// "Layla (sample)" -> "L": a note in brackets is not part of the name.
function initialOf(name: string | null | undefined): string {
  const clean = (name ?? '').replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  return ([...clean][0] ?? '').toUpperCase();
}

// The Profile tab (design/handoff/ProfilePremium.dc.html, Option 1 "Student card"): the student's berry card,
// calm rows with counts, and a short Account list.
export default function ProfileScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { session, isGuest } = useAuth();
  const placeKind = useAccountKind(session?.user.id);
  const { colors } = useTheme();
  const { showToast } = useToast();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const hasUnreadNotifs = useUnreadNotifications();

  // Loaded data is tagged with the account it belongs to; a slow load that finishes after the account changed
  // is never shown, so one person never sees another's profile or enquiries on a shared device.
  const [data, setData] = useState<Loaded | null>(null);
  const mine = data && data.owner === session?.user.id ? data : null;
  const profile = mine?.profile ?? null;
  const groups = mine?.groups ?? [];
  const [refreshing, setRefreshing] = useState(false);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [logoutConfirm, setLogoutConfirm] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Only the latest request may update the screen, so a slow older one cannot overwrite a newer result.
  const latestLoad = useRef(0);
  const load = useCallback(async () => {
    const userId = session?.user.id;
    if (!userId) return;
    const loadId = ++latestLoad.current;
    const [profileRes, privateRes, openRes, repliesRes, savedRes, groupRows] = await Promise.all([
      supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', userId).single(),
      supabase.from('profile_private').select('budget_aed, move_in_month, housemate_pref, gender, alert_new_places, alert_price_drops').eq('user_id', userId).maybeSingle(),
      // Counts only (no rows come back): open enquiries, unread updates from a residence, saved places.
      supabase.from('housing_enquiries').select('id', { count: 'exact', head: true }).eq('user_id', userId).in('status', OPEN_STATUSES),
      supabase.from('notifications').select('id', { count: 'exact', head: true })
        .eq('recipient_id', userId).eq('type', 'enquiry_status').eq('is_read', false),
      supabase.from('saved_residences').select('residence_id', { count: 'exact', head: true }).eq('user_id', userId),
      fetchMyGroups(userId).catch(() => [] as MyGroupRow[]),
    ]);
    if (loadId !== latestLoad.current) return;
    setData({
      owner: userId,
      profile: profileRes.data ? ({ ...(profileRes.data as Profile), ...(privateRes.data ?? {}) } as Profile) : null,
      openEnquiries: openRes.error ? null : openRes.count ?? 0,
      unreadReplies: repliesRes.error ? null : repliesRes.count ?? 0,
      savedCount: savedRes.error ? null : savedRes.count ?? 0,
      groups: groupRows,
    });
  }, [session]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const confirmLogout = () => supabase.auth.signOut();
  const confirmDelete = async () => {
    const userId = session?.user.id;
    if (!userId) return;
    if (isGuest) { showToast('Demo mode: make an account to manage one.', 'error'); return; }
    setDeleting(true);
    try {
      await deleteOwnAccount(userId);
    } catch (e) {
      setDeleting(false);
      showToast(e instanceof Error ? e.message : 'Couldn’t delete your account. Please try again.', 'error');
    }
  };

  const topBar = (
    <View style={styles.topBar}>
      <Text style={styles.screenTitle} accessibilityRole="header">Profile</Text>
      <Pressable hitSlop={8} style={styles.iconBtn} onPress={() => navigation.navigate('Settings')} accessibilityRole="button" accessibilityLabel="Settings">
        <Icon name="settings" size={18} color={colors.ink} />
      </Pressable>
    </View>
  );

  if (!profile) {
    // Loading in the shapes of the card and the rows, so the page does not jump.
    return (
      <View style={[styles.container, { paddingTop: insets.top + 12 }]} accessibilityLabel="Loading your profile">
        <Content>
          {topBar}
          <View style={styles.skeletonCard}>
            <View style={styles.cardTop}>
              <Skeleton style={{ width: 60, height: 60, borderRadius: 30 }} />
              <View style={{ flex: 1, gap: 8 }}>
                <Skeleton style={{ height: 20, width: '60%' }} />
                <Skeleton style={{ height: 13, width: '45%' }} />
              </View>
              <Skeleton style={{ width: 64, height: 44, borderRadius: 12 }} />
            </View>
            <View style={[styles.lookingFor, { borderTopColor: colors.line, gap: 8 }]}>
              <Skeleton style={{ height: 11, width: 90 }} />
              <Skeleton style={{ height: 14, width: '80%' }} />
            </View>
          </View>
          <ListGroup style={{ marginTop: 22 }}>
            {[0, 1, 2, 3, 4].map((i) => (
              <View key={i} style={styles.skeletonRow}>
                <Skeleton style={{ width: 20, height: 20, borderRadius: 6 }} />
                <Skeleton style={{ height: 15, width: '45%' }} />
              </View>
            ))}
          </ListGroup>
        </Content>
      </View>
    );
  }

  // The kind of place (first open) is kept on this phone; it joins the line when set.
  const kindLabel = placeKind && placeKind !== 'unsure' ? KIND_LABEL[placeKind].toLowerCase() : null;
  const summary = [preferenceSummary(profile), kindLabel].filter(Boolean).join(' · ') || null;
  const unreadReplies = mine?.unreadReplies ?? 0;
  const enquiriesCount = enquiriesLine(unreadReplies, mine?.openEnquiries ?? 0);
  const groupsCount = groupsLine(groups.length);
  const alertsCount = alertsLine(profile);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ paddingBottom: 130, paddingTop: insets.top + 12 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.coral} />}
    >
      <Content>
        {topBar}

        {/* The student card: the same berry gradient and shadow as Community's campus card. */}
        <View style={styles.cardWrap}>
          <BerryGradient style={styles.card}>
            <View style={styles.cardTop}>
              <View style={styles.avatarRing}>
                {profile.avatar_url ? (
                  <Image source={{ uri: profile.avatar_url }} style={styles.avatar} transition={200} accessibilityIgnoresInvertColors />
                ) : (
                  <View style={[styles.avatar, styles.initials]}>
                    <Text style={styles.initialsText} allowFontScaling={false}>{initialOf(profile.display_name)}</Text>
                  </View>
                )}
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.name} numberOfLines={2}>{profile.display_name}</Text>
                <Text style={styles.uni} numberOfLines={2}>{profile.university || 'Add your university'}</Text>
              </View>
              <Pill label="Edit" tone="onBerry" onPress={() => navigation.navigate('EditProfile')} accessibilityLabel="Edit profile" />
            </View>
            <AnimatedPressable
              style={styles.lookingFor} onPress={() => navigation.navigate('EditProfile')} dimTo={0.7} scaleTo={0.99}
              accessibilityRole="button"
              accessibilityLabel={summary ? `Looking for: ${summary}. Edit` : 'Set your budget and move-in month'}
            >
              <Text style={styles.lookingLabel}>LOOKING FOR</Text>
              <Text style={styles.lookingText}>{summary ?? 'Set your budget and move-in month'}</Text>
            </AnimatedPressable>
          </BerryGradient>
        </View>
        {profile.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}

        <ListGroup style={{ marginTop: profile.bio ? 18 : 22 }}>
          <ListRow
            label="My enquiries" icon="mail" iconColor={colors.coral} count={enquiriesCount} dot={unreadReplies > 0}
            onPress={() => navigation.navigate('MyEnquiries')}
          />
          <ListRow
            label="Saved places" icon="heart" iconColor={colors.coral} count={savedLine(mine?.savedCount)}
            onPress={() => navigation.navigate('Saved')}
          />
          <ListRow
            label="Enquire with friends" icon="users" iconColor={colors.mintText} count={groupsCount} open={groupsOpen}
            onPress={() => setGroupsOpen((o) => !o)}
            a11y={['Enquire with friends', groupsCount, groupsOpen ? 'showing your groups' : 'show your groups'].filter(Boolean).join(', ')}
          />
          {groupsOpen ? (
            // Opens in place, like Community's Events row: the groups, then joining one with a code.
            <View style={styles.groupsBody}>
              {groups.map((g) => (
                <AnimatedPressable
                  key={g.id} style={styles.groupRow} dimTo={0.55} scaleTo={0.99}
                  onPress={() => navigation.navigate('EnquiryGroup', { groupId: g.id })}
                  accessibilityRole="button" accessibilityLabel={`Group for ${g.residence_name}, ${g.members === 1 ? '1 person' : `${g.members} people`}, ${g.status === 'sent' ? 'enquiry sent' : 'open'}`}
                >
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.groupName} numberOfLines={1}>{g.residence_name}</Text>
                    <Text style={styles.groupMeta}>{g.members === 1 ? '1 person' : `${g.members} people`} · {g.status === 'sent' ? 'Enquiry sent' : 'Open'}</Text>
                  </View>
                  <Icon name="chevron-right" size={14} color={colors.inkSoft} />
                </AnimatedPressable>
              ))}
              <Text style={styles.groupHelp}>Friends taking a whole home together can send one enquiry as a group. A friend sent you a code?</Text>
              <SecondaryButton label="Join with a code" icon="users" onPress={() => navigation.navigate('JoinGroup')} height={44} style={{ alignSelf: 'flex-start' }} />
            </View>
          ) : null}
          <ListRow label="Alerts" icon="zap" iconColor={colors.dealText} count={alertsCount} onPress={() => navigation.navigate('Alerts')} />
          <ListRow
            label="Notifications" icon="bell" iconColor={colors.ink} dot={hasUnreadNotifs}
            onPress={() => navigation.navigate('Notifications')}
          />
        </ListGroup>

        <SectionLabel style={{ marginTop: 26, marginBottom: 4 }}>Account</SectionLabel>
        <ListGroup>
          <ListRow label="Change password" tone="quiet" onPress={() => navigation.navigate('ChangePassword')} />
          <ListRow label="Log out" tone="quiet" chevron={false} onPress={() => setLogoutConfirm(true)} />
          <ListRow
            label="Delete account" tone="danger" chevron={false} disabled={deleting} onPress={() => setDeleteConfirm(true)}
            a11y={deleting ? 'Deleting your account' : 'Delete account'}
            right={deleting ? <ActivityIndicator color={colors.coral} size="small" /> : null}
          />
        </ListGroup>
      </Content>

      <ActionSheet
        visible={logoutConfirm}
        onClose={() => setLogoutConfirm(false)}
        title="Log out?"
        actions={[{ label: 'Log out', destructive: true, onPress: confirmLogout }]}
      />
      <ActionSheet
        visible={deleteConfirm}
        onClose={() => setDeleteConfirm(false)}
        title="Delete your account?"
        message="This permanently deletes your profile, saved places, enquiries and messages. This can’t be undone."
        actions={[{ label: 'Delete account', destructive: true, onPress: confirmDelete }]}
      />
    </ScrollView>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.sand },
    topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: GUTTER, marginBottom: 16 },
    screenTitle: { fontFamily: 'SchibstedGrotesk_700Bold', fontSize: 30, letterSpacing: -0.6, color: colors.ink },
    iconBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
    // The shadow sits on the wrapper so the rounded gradient can clip cleanly (as on Community).
    cardWrap: {
      marginHorizontal: GUTTER, borderRadius: 24,
      shadowColor: DEEP_BERRY, shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 10 }, elevation: 6,
    },
    card: { borderRadius: 24, padding: 18, gap: 14, overflow: 'hidden' },
    cardTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
    // A white ring around the photo or initials; the card is berry in both themes, so these colours are fixed.
    avatarRing: { width: 66, height: 66, borderRadius: 33, backgroundColor: 'rgba(255,255,255,0.9)', alignItems: 'center', justifyContent: 'center' },
    avatar: { width: 60, height: 60, borderRadius: 30 },
    initials: { backgroundColor: lightColors.coralSoft, alignItems: 'center', justifyContent: 'center' },
    initialsText: { fontFamily: TITLE_FONT, fontSize: 22, color: DEEP_BERRY },
    name: { fontFamily: TITLE_FONT, fontSize: 21, lineHeight: 25, letterSpacing: -0.4, color: '#FFFFFF' },
    uni: { fontFamily: 'HankenGrotesk_600SemiBold', fontSize: 13, lineHeight: 18, color: '#FFFFFF', opacity: 0.85, marginTop: 2 },
    lookingFor: { borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.25)', paddingTop: 12, minHeight: 44, gap: 3 },
    lookingLabel: { fontFamily: BOLD, fontSize: 12, lineHeight: 16, letterSpacing: 0.6, color: '#FFFFFF', opacity: 0.8 },
    lookingText: { fontFamily: BOLD, fontSize: 14, lineHeight: 20, color: '#FFFFFF' },
    bio: { fontSize: 14, lineHeight: 20, color: colors.inkBody, paddingHorizontal: GUTTER, marginTop: 16 },
    groupsBody: { borderTopWidth: 1, borderTopColor: colors.line, paddingVertical: 12, paddingLeft: 32, gap: 10 },
    groupRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
    groupName: { fontFamily: BOLD, fontSize: 15, color: colors.ink },
    groupMeta: { fontSize: 13, color: colors.inkSoft, marginTop: 2 },
    groupHelp: { fontSize: 13, lineHeight: 18, color: colors.inkSoft },
    skeletonCard: { marginHorizontal: GUTTER, borderRadius: 24, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white, padding: 18, gap: 14 },
    skeletonRow: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, borderTopColor: colors.line },
  });
}
