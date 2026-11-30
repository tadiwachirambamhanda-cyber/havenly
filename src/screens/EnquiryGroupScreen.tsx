import React, { useCallback, useMemo, useState } from 'react';
import { View, StyleSheet, ScrollView, RefreshControl, Share } from 'react-native';
import { Text } from '@/components/Text';
import { useNavigation, useRoute, useFocusEffect, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Clipboard from 'expo-clipboard';
import InitialsAvatar from '@/components/InitialsAvatar';
import ActionSheet from '@/components/ActionSheet';
import Skeleton from '@/components/Skeleton';
import { FormBar } from '@/components/FormParts';
import { useFirstLoadStagger, StaggerItem } from '@/components/Stagger';
import { Notice, PrimaryButton, StateBlock, TextButton } from '@/components/housing/parts';
import { BackHeader, CodeBox, GroupStepList, PlaceSummary, ShareLine, SmallLabel } from '@/components/housing/groupParts';
import { groupSteps } from '@/components/housing/groupSteps';
import { billsInputOf, priceInfo } from '@/components/housing/listingModel';
import { useAuth } from '@/lib/AuthContext';
import { useTheme } from '@/lib/ThemeContext';
import { useToast } from '@/lib/ToastContext';
import { haptics } from '@/lib/haptics';
import { fetchGroup, leaveGroup, type GroupView } from '@/lib/groupEnquiryApi';
import { GROUP_MAX, canSendGroup, eachPersonLine, groupErrorMessage, groupStatusLine, shareMessage } from '@/lib/groupEnquiry';
import { splitRent } from '@/lib/rentSplit';
import { spacing } from '@/theme/tokens';
import type { ColorTokens } from '@/theme/tokens';
import type { RootStackParamList } from '@/navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'EnquiryGroup'>;

export default function EnquiryGroupScreen() {
  const navigation = useNavigation<Nav>();
  const { groupId } = useRoute<Route>().params;
  const { session } = useAuth();
  const { colors } = useTheme();
  const { showToast } = useToast();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const myId = session?.user.id;

  const [group, setGroup] = useState<GroupView | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'failed'>('loading');
  const [refreshing, setRefreshing] = useState(false);
  const [leaveConfirm, setLeaveConfirm] = useState(false);
  const stagger = useFirstLoadStagger(state === 'ready');

  const load = useCallback(async () => {
    try {
      const g = await fetchGroup(groupId);
      setGroup(g);
      setState(g ? 'ready' : 'missing');
    } catch {
      setState('failed');
    }
  }, [groupId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const header = <BackHeader title="Your group" />;

  if (state === 'loading') {
    return (
      <View style={styles.container} accessibilityLabel="Loading your group">
        {header}
        <View style={[styles.column, styles.pad, { paddingTop: 8 }]}>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Skeleton style={{ width: 56, height: 56, borderRadius: 14 }} />
            <View style={{ flex: 1, gap: 8 }}>
              <Skeleton style={{ height: 16, width: '70%', borderRadius: 6 }} />
              <Skeleton style={{ height: 12, width: '50%', borderRadius: 6 }} />
            </View>
          </View>
          <Skeleton style={{ height: 120, borderRadius: 22 }} />
          <Skeleton style={{ height: 160, borderRadius: 22 }} />
        </View>
      </View>
    );
  }
  if (state !== 'ready' || !group) {
    return (
      <View style={styles.container}>
        {header}
        <StateBlock
          icon="alert-circle" kind={state === 'failed' ? 'error' : 'note'}
          title={state === 'failed' ? 'We could not load this group' : 'This group is not available'}
          body={state === 'failed' ? 'Check your connection and try again.' : 'It may have been closed, or you may no longer be in it.'}
          primary={state === 'failed' ? { label: 'Try again', onPress: () => { setState('loading'); load(); } } : { label: 'Back', onPress: () => navigation.goBack() }}
        />
      </View>
    );
  }

  const isOrganiser = group.organiser_id === myId;
  const organiserName = group.members.find((m) => m.user_id === group.organiser_id)?.display_name ?? 'the organiser';
  const count = group.members.length;
  const rent = group.residence ? priceInfo(group.residence).now : null;
  const split = group.residence && rent != null && count >= 1 && count <= 10
    ? splitRent({ rentAed: rent, depositAed: group.residence.deposit_aed, feesAed: group.residence.move_in_fee_aed, bills: billsInputOf(group.residence), people: count })
    : null;
  const open = group.status === 'open';
  const steps = groupSteps({ status: group.status, members: count, isOrganiser, organiserName });
  const shareText = eachPersonLine(split, count);

  const shareCode = async () => {
    haptics.tap();
    const message = shareMessage(group.invite_code, group.residence?.name ?? 'a home');
    try {
      await Share.share({ message });
    } catch {
      await Clipboard.setStringAsync(message);
      showToast('Copied. Paste it into a message to your friends.');
    }
  };
  const copyCode = async () => { await Clipboard.setStringAsync(group.invite_code); haptics.success(); showToast('Code copied'); };

  const confirmLeave = async () => {
    try {
      await leaveGroup(group.id);
      showToast(isOrganiser ? 'The group was closed.' : 'You left the group.');
      navigation.goBack();
    } catch (e) {
      showToast(groupErrorMessage(e, 'Couldn’t do that. Try again.'), 'error');
    }
  };

  const sendAction = open && isOrganiser;
  const seeEnquiries = group.status === 'sent';

  return (
    <View style={styles.container}>
      {header}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.coral} />}
      >
        <View style={[styles.column, styles.pad]}>
          <PlaceSummary home={group.residence} name="A home" style={{ paddingTop: 8 }} />
          <ShareLine text={shareText} mint={!!split && count >= 2} />

          {steps ? (
            <View style={styles.card}>
              <GroupStepList steps={steps} />
            </View>
          ) : (
            <Notice kind="note">{groupStatusLine(group.status, isOrganiser, organiserName, count)}</Notice>
          )}

          {open ? (
            <View style={{ gap: 6 }}>
              <CodeBox code={group.invite_code}>
                <View style={styles.codeButtons}>
                  <TextButton label="Share the code" icon="send" onPress={shareCode} />
                  <TextButton label="Copy code" icon="copy" onPress={copyCode} />
                </View>
              </CodeBox>
              <Text style={styles.hint}>Friends join from Profile, “Join with a code”. Up to {GROUP_MAX} people.</Text>
            </View>
          ) : null}

          <View style={{ gap: 8 }}>
            <SmallLabel>{`${count === 1 ? '1 person' : `${count} people`} in this group`}</SmallLabel>
            <View style={styles.membersCard}>
              {group.members.map((m, i) => {
                const you = m.user_id === myId;
                const role = m.user_id === group.organiser_id ? 'Started it' : 'Joined';
                return (
                  <StaggerItem key={m.user_id} entering={stagger(i)}>
                    <View
                      style={[styles.memberRow, i > 0 && styles.divider]}
                      accessible
                      accessibilityLabel={[m.display_name, you ? 'you' : null, m.university, role].filter(Boolean).join(', ')}
                    >
                      <InitialsAvatar name={m.display_name} style={styles.avatar} />
                      <View style={{ flex: 1 }}>
                        <View style={styles.nameLine}>
                          <Text style={styles.name} numberOfLines={1}>{m.display_name}</Text>
                          {you ? <View style={styles.youTag}><Text style={styles.youText}>You</Text></View> : null}
                        </View>
                        {m.university ? <Text style={styles.meta} numberOfLines={1}>{m.university}</Text> : null}
                      </View>
                      <Text style={[styles.role, role === 'Started it' && styles.roleLead]}>{role}</Text>
                    </View>
                  </StaggerItem>
                );
              })}
            </View>
          </View>

          {open ? (
            <TextButton
              label={isOrganiser ? 'Close this group' : 'Leave this group'}
              color={colors.errorText}
              onPress={() => setLeaveConfirm(true)}
              style={{ alignSelf: 'center' }}
            />
          ) : null}
        </View>
      </ScrollView>

      {sendAction || seeEnquiries ? (
        <FormBar>
          <View style={styles.column}>
            {sendAction ? (
              <PrimaryButton
                label={canSendGroup(count) ? 'Send the enquiry as a group' : 'Waiting for a friend to join'}
                disabled={!canSendGroup(count)}
                onPress={() => group.residence && navigation.navigate('HousingEnquiry', { residenceId: group.residence_id, kind: 'viewing', groupId: group.id })}
              />
            ) : (
              <PrimaryButton label="See my enquiries" onPress={() => navigation.navigate('MyEnquiries')} />
            )}
          </View>
        </FormBar>
      ) : null}

      <ActionSheet
        visible={leaveConfirm}
        onClose={() => setLeaveConfirm(false)}
        title={isOrganiser ? 'Close this group?' : 'Leave this group?'}
        message={isOrganiser ? 'The code stops working and nobody else can join. You can start a new group later.' : 'You can join again with the code while the group is open.'}
        actions={[{ label: isOrganiser ? 'Close group' : 'Leave group', destructive: true, onPress: confirmLeave }]}
      />
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.sand },
    pad: { paddingHorizontal: spacing.lg },
    column: { width: '100%', maxWidth: 680, alignSelf: 'center', gap: 18 },
    card: { backgroundColor: colors.white, borderRadius: 22, borderWidth: 1, borderColor: colors.line, padding: 16 },
    codeButtons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 22 },
    hint: { fontSize: 13, color: colors.inkSoft, textAlign: 'center', lineHeight: 18 },
    membersCard: { backgroundColor: colors.white, borderRadius: 22, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 14, overflow: 'hidden' },
    memberRow: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
    divider: { borderTopWidth: 1, borderTopColor: colors.line },
    avatar: { width: 40, height: 40, borderRadius: 20 },
    nameLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    name: { flexShrink: 1, fontFamily: 'HankenGrotesk_700Bold', fontSize: 15, color: colors.ink },
    youTag: { backgroundColor: colors.tintBg, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 },
    youText: { fontFamily: 'HankenGrotesk_700Bold', fontSize: 12, color: colors.inkSoft },
    meta: { fontSize: 13.5, color: colors.inkSoft, marginTop: 1 },
    role: { fontFamily: 'HankenGrotesk_600SemiBold', fontSize: 13, color: colors.inkSoft },
    roleLead: { color: colors.ink, fontFamily: 'HankenGrotesk_700Bold' },
  });
}
