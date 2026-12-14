import { chatBubbleText } from '@/utils/chatMessage';
import { chatRuns, isNearBottom, type RunPlace } from '@/components/messages/chatModel';
import { chatErrorMessage, isDemoRefusal } from '@/components/messages/chatErrors';
import React, { useEffect, useMemo, useState, useRef } from 'react';
import { View, StyleSheet, FlatList, Modal, KeyboardAvoidingView, Platform } from 'react-native';
import { Text, TextInput } from '@/components/Text';
import Animated, { FadeInDown } from 'react-native-reanimated';
import AnimatedPressable from '@/components/AnimatedPressable';
import BackButton from '@/components/BackButton';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import InitialsAvatar from '@/components/InitialsAvatar';
import Icon from '@/components/Icon';
import { supabase } from '@/lib/supabase';
import { PROFILE_COLUMNS } from '@/lib/dbColumns';
import { useAuth } from '@/lib/AuthContext';
import { useTheme } from '@/lib/ThemeContext';
import { useToast } from '@/lib/ToastContext';
import { haptics } from '@/lib/haptics';
import { calmDuration, calmEasing } from '@/lib/animations';
import { markConversationRead, uploadGroupIcon } from '@/lib/conversations';
import { PhotoProblem } from '@/lib/communityPhotos';
import { blockUser, submitReport } from '@/lib/safety';
import ReportModal from '@/components/ReportModal';
import ActionSheet from '@/components/ActionSheet';
import { radius, spacing } from '@/theme/tokens';
import type { ColorTokens } from '@/theme/tokens';
import { timeAgo } from '@/utils/timeAgo';
import { groupDisplayName } from '@/utils/groupDisplayName';
import type { Conversation, Message, Profile } from '@/types';
import type { RootStackParamList } from '@/navigation/RootNavigator';

type Route = RouteProp<RootStackParamList, 'Chat'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;
// A message that just arrived (sent locally or pushed in via realtime) only
// plays its entrance animation while this timestamp is recent — carried on
// the message itself, not a separate ref, so a row can't be inserted without
// declaring whether it's fresh, and remounting later (scrolling away and
// back) naturally stops replaying it once the timestamp ages out.
// _key stays the same when a pending message is swapped for the saved row,
// so the bubble doesn't remount (or re-animate) when the server replies.
// _fresh marks a message that just arrived so its bubble animates in; a
// timer in the screen clears it a few seconds later (see the effect below).
type ChatMessage = Message & { _fresh?: boolean; _pending?: boolean; _key?: string };
// The database refuses longer messages (messages_body_max).
const MESSAGE_MAX = 2000;
const asFresh = (message: Message): ChatMessage => ({ ...message, _fresh: true });

export default function ChatScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { conversationId, otherUserId } = route.params;
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const { colors } = useTheme();
  const { showToast } = useToast();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const myId = session?.user.id;

  const [otherUser, setOtherUser] = useState<Profile | null>(null);
  const [members, setMembers] = useState<Profile[]>([]);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [reportModalVisible, setReportModalVisible] = useState(false);
  const [optionsVisible, setOptionsVisible] = useState(false);
  const [blockConfirmVisible, setBlockConfirmVisible] = useState(false);
  const [leaveConfirmVisible, setLeaveConfirmVisible] = useState(false);
  const [membersModalVisible, setMembersModalVisible] = useState(false);
  const [groupNameDraft, setGroupNameDraft] = useState('');
  const [savingIcon, setSavingIcon] = useState(false);
  const [responding, setResponding] = useState(false);
  const listRef = useRef<FlatList>(null);
  // Whether the reader is at the newest message. Starts true so the chat opens
  // at the bottom; scrolling up to older messages turns it off, so a new
  // message does not pull them back down.
  const atBottomRef = useRef(true);
  // The first scroll (opening the chat) is instant; later ones animate on phones.
  const openedAtBottomRef = useRef(false);
  // Uses the scroll view's own scrollToEnd: it reads the real content height
  // (web) or runs natively, where FlatList's scrollToEnd estimates the end from
  // row sizes that are not measured yet when the chat first renders (on web it
  // landed at the oldest message). Web jumps instead of animating, because a
  // smooth scroll there can be cut short by the next layout.
  const scrollToNewest = () => {
    const animated = openedAtBottomRef.current && Platform.OS !== 'web';
    const responder = listRef.current?.getScrollResponder() as { scrollToEnd?: (o: { animated: boolean }) => void } | undefined;
    if (responder?.scrollToEnd) responder.scrollToEnd({ animated });
    else listRef.current?.scrollToEnd({ animated });
  };
  const isGroup = conversation?.is_group ?? false;
  const memberById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  // Where each bubble sits in a run from one sender: the time shows once under a run, a group's name once above it.
  const runByKey = useMemo(() => {
    const runs = chatRuns(messages);
    return new Map<string, RunPlace>(messages.map((m, i) => [m._key ?? m.id, runs[i]]));
  }, [messages]);
  const canSend = input.trim().length > 0;

  const openMembersModal = () => {
    setGroupNameDraft(conversation?.name ?? '');
    setMembersModalVisible(true);
  };

  const saveGroupName = async () => {
    const trimmed = groupNameDraft.trim();
    if (!conversation || trimmed === (conversation.name ?? '')) return;
    const { error } = await supabase.from('conversations').update({ name: trimmed || null }).eq('id', conversationId);
    if (error) { showToast('Couldn’t rename the group. Try again.', 'error'); return; }
    setConversation((prev) => prev && { ...prev, name: trimmed || null });
  };

  const pickGroupIcon = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8, allowsEditing: true, aspect: [1, 1] });
    if (result.canceled) return;
    setSavingIcon(true);
    try {
      const iconUrl = await uploadGroupIcon(conversationId, result.assets[0].uri, result.assets[0].mimeType);
      setConversation((prev) => prev && { ...prev, icon_url: iconUrl });
    } catch (e) {
      showToast(e instanceof PhotoProblem ? e.message : 'Couldn’t update the group photo. Try again.', 'error');
    } finally {
      setSavingIcon(false);
    }
  };

  // Clears the "just arrived" flag a few seconds after the latest message so
  // the entrance animation only ever plays for new bubbles, never when an
  // old one is re-created as the list scrolls.
  useEffect(() => {
    if (!messages.some((m) => m._fresh)) return;
    const timer = setTimeout(() => {
      setMessages((prev) => prev.map((m) => (m._fresh ? { ...m, _fresh: false } : m)));
    }, 4000);
    return () => clearTimeout(timer);
  }, [messages]);

  useEffect(() => {
    (async () => {
      const { data: conv } = await supabase.from('conversations').select('*').eq('id', conversationId).single();
      setConversation(conv as Conversation | null);
      if (!conv || !myId) return;

      const otherIds = (conv.participant_ids as string[]).filter((id) => id !== myId);
      if (conv.is_group) {
        const { data: memberProfiles } = otherIds.length
          ? await supabase.from('profiles').select(PROFILE_COLUMNS).in('id', otherIds)
          : { data: [] as Profile[] };
        setMembers((memberProfiles as Profile[]) ?? []);
      } else if (otherIds[0]) {
        const { data } = await supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', otherIds[0]).single();
        setOtherUser(data as Profile);
      }
    })();

    supabase.from('messages').select('*, shared_post:posts(id, title, tag, image_url, video_url)').eq('conversation_id', conversationId)
      .order('created_at', { ascending: true }).then(({ data }) => setMessages((data as unknown as Message[]) ?? []));

    if (myId) markConversationRead(conversationId, myId);

    // Dedupe by id in both handlers below: a message I send is appended
    // immediately in `send()` for instant feedback, then arrives again here
    // via realtime — without the check it would render twice.
    const channel = supabase.channel(`chat-${conversationId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` },
        async (payload) => {
          const incoming = payload.new as Message;
          // Realtime payloads carry only the raw row — no joins — so a
          // shared post needs its own fetch to render as a preview card.
          if (incoming.shared_post_id) {
            const { data: sharedPost } = await supabase.from('posts')
              .select('id, title, tag, image_url, video_url').eq('id', incoming.shared_post_id).maybeSingle();
            incoming.shared_post = sharedPost as Message['shared_post'];
          }
          setMessages((prev) => {
            if (prev.some((m) => m.id === incoming.id)) return prev;
            // My own message echoing back before send() finished: swap the
            // pending bubble for the saved row instead of adding a second one.
            const pendingIndex = prev.findIndex((m) => m._pending && m.sender_id === incoming.sender_id && m.body === incoming.body);
            if (pendingIndex >= 0) {
              const next = [...prev];
              next[pendingIndex] = { ...incoming, _fresh: true, _key: prev[pendingIndex]._key };
              return next;
            }
            return [...prev, asFresh(incoming)];
          });
          if (myId) markConversationRead(conversationId, myId);
        })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'conversations', filter: `id=eq.${conversationId}` },
        (payload) => setConversation(payload.new as Conversation))
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [conversationId, myId]);

  const send = async () => {
    if (!input.trim() || !myId) return;
    const body = input.trim();
    setInput('');
    // My own message always brings the chat to the bottom.
    atBottomRef.current = true;
    // Show the bubble straight away (dimmed until saved) rather than after
    // the round trip, so sending feels instant.
    const tempId = `pending-${Date.now()}`;
    const pending: ChatMessage = {
      id: tempId, _key: tempId, conversation_id: conversationId, sender_id: myId, body,
      created_at: new Date().toISOString(), shared_post_id: null, _fresh: true, _pending: true,
    };
    setMessages((prev) => [...prev, pending]);
    const { data: inserted, error } = await supabase.from('messages')
      .insert({ conversation_id: conversationId, sender_id: myId, body })
      .select().single();
    if (error) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      // Put the text back, unless something new was typed meanwhile.
      setInput((current) => current || body);
      // The demo's refusal already shows its banner: nothing to add or log.
      if (!isDemoRefusal(error)) console.error('Failed to send message:', error.message);
      const message = chatErrorMessage(error, 'send');
      if (message) showToast(message, 'error');
      return;
    }
    haptics.confirm();
    setMessages((prev) => (prev.some((m) => m.id === inserted.id)
      ? prev.filter((m) => m.id !== tempId)
      : prev.map((m) => (m.id === tempId ? { ...(inserted as Message), _fresh: true, _key: tempId } : m))));
    await supabase.from('conversations').update({ last_message: body, last_message_at: new Date().toISOString() }).eq('id', conversationId);
    await markConversationRead(conversationId, myId);
  };

  const respondToRequest = async (status: 'accepted' | 'declined') => {
    if (responding) return;
    haptics.tap();
    setResponding(true);
    // Ask for the changed row back: an update the database refuses on
    // permissions changes nothing without an error, so zero rows is a failure too.
    const { data, error } = await supabase.from('conversations').update({ status }).eq('id', conversationId).select('id');
    setResponding(false);
    const action = status === 'accepted' ? 'accept' : 'decline';
    if (error || !data || data.length === 0) {
      // Keep the request bar. The demo's refusal already shows its banner.
      if (error && !isDemoRefusal(error)) console.error(`Failed to ${action} request:`, error.message);
      const message = chatErrorMessage(error ?? { message: 'No rows updated', code: '42501' }, action);
      if (message) showToast(message, 'error');
      return;
    }
    setConversation((prev) => prev && { ...prev, status });
    if (status === 'declined') navigation.goBack();
  };

  const handleBlock = () => setBlockConfirmVisible(true);

  const confirmLeaveGroup = async () => {
    const { error } = await supabase.rpc('leave_group', { conversation_id_input: conversationId });
    if (error) { showToast('Couldn’t leave the group. Try again.', 'error'); return; }
    haptics.success();
    showToast('You left the group');
    navigation.goBack();
  };

  const confirmBlock = async () => {
    if (!myId || !otherUserId) return;
    try {
      await blockUser(myId, otherUserId);
      haptics.success();
      navigation.goBack();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Couldn’t block. Try again.', 'error');
    }
  };

  const openOptions = () => setOptionsVisible(true);

  const handleReportSubmit = async (reason: string) => {
    setReportModalVisible(false);
    if (!myId || !otherUserId) return;
    try {
      await submitReport(myId, 'user', otherUserId, reason);
      showToast('Thanks, we’ve got your report.');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Couldn’t submit report.', 'error');
    }
  };

  const isInitiator = conversation?.initiator_id === myId;
  const isPending = conversation?.status === 'pending';
  const isDeclined = conversation?.status === 'declined';
  const showAcceptDecline = isPending && !isInitiator;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.container}>
        <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
          <BackButton style={styles.back}>
            <Icon name="arrow-left" size={18} color={colors.ink} />
          </BackButton>
          <AnimatedPressable
            style={styles.headerAuthorTap}
            onPress={() => { if (isGroup) openMembersModal(); }}
            disabled={!isGroup}
            accessibilityRole={isGroup ? 'button' : 'header'}
            accessibilityLabel={isGroup ? 'View group info' : otherUser?.display_name ?? undefined}
          >
            {isGroup ? (
              conversation?.icon_url ? (
                <Image source={{ uri: conversation.icon_url }} style={styles.headerAvatar} transition={200} />
              ) : (
                <View style={[styles.headerAvatar, styles.groupAvatar]}>
                  <Icon name="users" size={16} color={colors.coral} />
                </View>
              )
            ) : otherUser?.avatar_url ? (
              <Image source={{ uri: otherUser.avatar_url }} style={styles.headerAvatar} transition={200} />
            ) : (
              <InitialsAvatar name={otherUser?.display_name} style={styles.headerAvatar} />
            )}
            <View style={{ flexShrink: 1, minWidth: 0 }}>
              <Text style={styles.headerName} numberOfLines={1}>{isGroup ? groupDisplayName(conversation!, members) : otherUser?.display_name ?? '…'}</Text>
              {isGroup && <Text style={styles.headerSub}>{members.length + 1} members</Text>}
            </View>
          </AnimatedPressable>
          <View style={{ flex: 1 }} />
          <AnimatedPressable hitSlop={8} style={styles.overflow} onPress={openOptions} accessibilityRole="button" accessibilityLabel="More options">
            <Icon name="more-horizontal" size={20} color={colors.ink} />
          </AnimatedPressable>
        </View>

        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(item) => item._key ?? item.id}
          contentContainerStyle={{ padding: spacing.lg, width: '100%', maxWidth: 720, alignSelf: 'center' }}
          // A small gap inside a run from one sender, a bigger one between runs.
          ItemSeparatorComponent={({ leadingItem }: { leadingItem?: ChatMessage }) => (
            <View style={{ height: leadingItem && runByKey.get(leadingItem._key ?? leadingItem.id)?.end ? 14 : 4 }} />
          )}
          renderItem={({ item }) => {
            const mine = item.sender_id === myId;
            const textStyle = mine ? styles.bubbleTextMe : styles.bubbleTextThem;
            const run = runByKey.get(item._key ?? item.id) ?? { start: true, end: true };
            const senderName = isGroup && !mine && run.start ? memberById.get(item.sender_id)?.display_name : null;
            const isFresh = !!item._fresh;
            return (
              // ItemSeparatorComponent here, not `gap` on the FlatList's
              // contentContainerStyle — gap inside a FlatList content container is
              // unreliable on native (it renders fine on web, which is all that could
              // be checked live here, but was reported as a much bigger gap than 8px
              // on a real device) — and not per-row marginBottom either, since that
              // adds space after the last message too, unlike a real separator.
              <Animated.View entering={isFresh ? FadeInDown.duration(calmDuration).easing(calmEasing) : undefined}>
                {senderName && <Text style={styles.senderName}>{senderName}</Text>}
                <View style={[styles.bubble, mine ? styles.bubbleMe : styles.bubbleThem, item._pending && { opacity: 0.6 }]}>
                  <Text style={textStyle}>{chatBubbleText(item)}</Text>
                </View>
                {run.end ? (
                  <Text style={[styles.bubbleTime, mine && styles.bubbleTimeMine]}>{item._pending ? 'Sending…' : timeAgo(item.created_at)}</Text>
                ) : null}
              </Animated.View>
            );
          }}
          scrollEventThrottle={100}
          onScroll={({ nativeEvent }) => {
            atBottomRef.current = isNearBottom({
              contentHeight: nativeEvent.contentSize.height,
              offsetY: nativeEvent.contentOffset.y,
              viewportHeight: nativeEvent.layoutMeasurement.height,
            });
          }}
          // On open, when a message arrives while at the bottom, and after I send.
          onContentSizeChange={() => {
            if (!atBottomRef.current || messages.length === 0) return;
            scrollToNewest();
            openedAtBottomRef.current = true;
          }}
          // The list gets shorter when the keyboard opens: keep the newest message in view.
          onLayout={() => { if (atBottomRef.current && messages.length > 0) scrollToNewest(); }}
        />

        {showAcceptDecline ? (
          <View style={styles.requestBar}>
            <Text style={styles.requestText}>{otherUser?.display_name ?? 'This person'} wants to message you.</Text>
            <View style={styles.requestActions}>
              <AnimatedPressable style={styles.declineBtn} onPress={() => respondToRequest('declined')} disabled={responding} accessibilityRole="button" accessibilityLabel="Decline conversation" accessibilityState={{ disabled: responding }}>
                <Text style={styles.declineBtnText}>Decline</Text>
              </AnimatedPressable>
              <AnimatedPressable style={styles.acceptBtn} onPress={() => respondToRequest('accepted')} disabled={responding} accessibilityRole="button" accessibilityLabel="Accept conversation" accessibilityState={{ disabled: responding }}>
                <Text style={styles.acceptBtnText}>Accept</Text>
              </AnimatedPressable>
            </View>
          </View>
        ) : isDeclined ? (
          <View style={styles.requestBar}><Text style={styles.requestText}>This conversation was declined.</Text></View>
        ) : (
          <View style={[styles.inputRow, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
            {isPending && isInitiator && <Text style={styles.pendingHint}>Waiting for {otherUser?.display_name ?? 'them'} to accept your request</Text>}
            <View style={styles.inputInner}>
              <TextInput
                style={styles.input}
                placeholder="Message…"
                placeholderTextColor={colors.inkSoft}
                value={input}
                onChangeText={setInput}
                onSubmitEditing={send}
                maxLength={MESSAGE_MAX}
                accessibilityLabel="Message"
              />
              <AnimatedPressable
                style={[styles.sendBtn, !canSend && styles.sendBtnDisabled]}
                onPress={send}
                disabled={!canSend}
                accessibilityRole="button"
                accessibilityLabel="Send message"
                accessibilityState={{ disabled: !canSend }}
              >
                <Icon name="send" size={18} color="#FFFFFF" />
              </AnimatedPressable>
            </View>
          </View>
        )}
      </View>
      <ReportModal visible={reportModalVisible} onClose={() => setReportModalVisible(false)} onSubmit={handleReportSubmit} />
      <ActionSheet
        visible={optionsVisible}
        onClose={() => setOptionsVisible(false)}
        actions={isGroup
          ? [{ label: 'Leave group', destructive: true, onPress: () => setLeaveConfirmVisible(true) }]
          : [
            { label: 'Report user', onPress: () => setReportModalVisible(true) },
            { label: `Block @${otherUser?.username ?? 'user'}`, destructive: true, onPress: handleBlock },
          ]}
      />
      <ActionSheet
        visible={leaveConfirmVisible}
        onClose={() => setLeaveConfirmVisible(false)}
        title="Leave this group?"
        message="You'll stop getting its messages. Your earlier messages stay in the chat, and you can only rejoin if someone adds you again."
        actions={[{ label: 'Leave group', destructive: true, onPress: confirmLeaveGroup }]}
      />
      <ActionSheet
        visible={blockConfirmVisible}
        onClose={() => setBlockConfirmVisible(false)}
        title={`Block @${otherUser?.username ?? 'this user'}?`}
        message="They won't be able to message you or see each other's posts anymore."
        actions={[{ label: 'Block', destructive: true, onPress: confirmBlock }]}
      />
      <Modal visible={membersModalVisible} transparent animationType="fade" onRequestClose={() => setMembersModalVisible(false)}>
        {/* A tap on the dim area closes; it is not a control (screen readers close with the escape gesture or by choosing a member). */}
        <AnimatedPressable style={styles.membersBackdrop} onPress={() => setMembersModalVisible(false)} accessible={false} focusable={false} importantForAccessibility="no">
          <AnimatedPressable style={[styles.membersCard, { paddingBottom: insets.bottom + spacing.md }]} onPress={(e) => e.stopPropagation()} accessible={false} focusable={false} onAccessibilityEscape={() => setMembersModalVisible(false)}>
            <View style={styles.membersHandle} />
            <AnimatedPressable hitSlop={8} style={styles.groupIconEdit} onPress={pickGroupIcon} accessibilityRole="button" accessibilityLabel="Change group photo">
              {conversation?.icon_url ? (
                <Image source={{ uri: conversation.icon_url }} style={styles.groupIconEditImg} transition={200} />
              ) : (
                <View style={[styles.groupIconEditImg, styles.groupAvatar]}>
                  <Icon name="users" size={22} color={colors.coral} />
                </View>
              )}
              <View style={styles.groupIconEditBadge}>
                {savingIcon ? <Icon name="loader" size={11} color="white" /> : <Icon name="camera" size={11} color="white" />}
              </View>
            </AnimatedPressable>
            <View style={styles.groupNameRow}>
              <TextInput
                style={styles.groupNameInput}
                placeholder="Name this group…"
                placeholderTextColor={colors.inkSoft}
                value={groupNameDraft}
                onChangeText={setGroupNameDraft}
                onBlur={saveGroupName}
                onSubmitEditing={saveGroupName}
              />
            </View>
            <Text style={styles.membersSubtitle}>{members.length + 1} members</Text>
            <FlatList
              data={members}
              keyExtractor={(item) => item.id}
              contentContainerStyle={{ paddingTop: spacing.md }}
              renderItem={({ item }) => (
                <AnimatedPressable
                  style={styles.memberRow}
                  onPress={() => setMembersModalVisible(false)}
                  accessibilityRole="button"
                  accessibilityHint="Closes the members list"
                >
                  {item.avatar_url ? (
                    <Image source={{ uri: item.avatar_url }} style={styles.memberAvatar} transition={200} />
                  ) : (
                    <InitialsAvatar name={item.display_name} style={styles.memberAvatar} />
                  )}
                  <View>
                    <Text style={styles.memberName}>{item.display_name}</Text>
                    <Text style={styles.memberHandle}>@{item.username}</Text>
                  </View>
                </AnimatedPressable>
              )}
            />
          </AnimatedPressable>
        </AnimatedPressable>
      </Modal>
    </KeyboardAvoidingView>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.sand },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 12,
    paddingHorizontal: spacing.lg, borderBottomWidth: 1, borderColor: colors.line,
  },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  overflow: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  headerAuthorTap: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, flexShrink: 1 },
  headerAvatar: { width: 40, height: 40, borderRadius: 20 },
  groupAvatar: { backgroundColor: colors.coralSoft, alignItems: 'center', justifyContent: 'center' },
  headerName: { fontFamily: 'HankenGrotesk_700Bold', fontSize: 17, color: colors.ink },
  headerSub: { fontSize: 13, color: colors.inkSoft, marginTop: 1 },
  senderName: { fontFamily: 'HankenGrotesk_700Bold', fontSize: 12, color: colors.inkSoft, marginBottom: 3, marginLeft: 4 },
  // Radius 18 with a smaller corner at the bottom on the sender's side.
  bubble: { maxWidth: '78%', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18 },
  bubbleThem: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, alignSelf: 'flex-start', borderBottomLeftRadius: 6 },
  bubbleMe: { backgroundColor: colors.coralFill, alignSelf: 'flex-end', borderBottomRightRadius: 6 },
  bubbleTextThem: { color: colors.ink, fontSize: 15, lineHeight: 21 },
  bubbleTextMe: { color: 'white', fontSize: 15, lineHeight: 21 },
  bubbleTime: { color: colors.inkSoft, fontSize: 12, marginTop: 4, marginHorizontal: 4, alignSelf: 'flex-start' },
  bubbleTimeMine: { alignSelf: 'flex-end' },
  bubbleShared: { padding: 8 },
  sharedPostRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 190 },
  sharedPostThumb: { width: 46, height: 46, borderRadius: radius.sm },
  sharedPostTag: { fontFamily: 'HankenGrotesk_700Bold', fontSize: 12, lineHeight: 16, textTransform: 'uppercase', letterSpacing: 0.6, opacity: 0.7 },
  sharedPostTitle: { fontSize: 13, fontWeight: '700', marginTop: 2, lineHeight: 16 },
  inputRow: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, backgroundColor: colors.white, borderTopWidth: 1, borderColor: colors.line },
  inputInner: { flexDirection: 'row', gap: 10, alignItems: 'center', width: '100%', maxWidth: 720, alignSelf: 'center' },
  pendingHint: { fontSize: 13, color: colors.inkSoft, marginBottom: 8, textAlign: 'center' },
  input: { flex: 1, minWidth: 0, minHeight: 44, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.fieldLine, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16, color: colors.ink },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.coralFill, alignItems: 'center', justifyContent: 'center' },
  sendBtnDisabled: { opacity: 0.4 },
  requestBar: { padding: spacing.lg, backgroundColor: colors.white, borderTopWidth: 1, borderColor: colors.line, alignItems: 'center' },
  requestText: { fontSize: 15, color: colors.inkSoft, marginBottom: 12, textAlign: 'center' },
  requestActions: { flexDirection: 'row', gap: 10 },
  declineBtn: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 22, borderRadius: 24, borderWidth: 1, borderColor: colors.fieldLine, backgroundColor: colors.white },
  declineBtnText: { fontFamily: 'HankenGrotesk_700Bold', fontSize: 15, color: colors.ink },
  acceptBtn: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 22, borderRadius: 24, backgroundColor: colors.coralFill },
  acceptBtnText: { fontFamily: 'HankenGrotesk_700Bold', fontSize: 15, color: 'white' },
  membersBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  membersCard: {
    backgroundColor: colors.sand, borderTopLeftRadius: 22, borderTopRightRadius: 22,
    padding: spacing.lg, maxHeight: '70%',
  },
  membersHandle: { width: 36, height: 4, borderRadius: 2, backgroundColor: colors.line, alignSelf: 'center', marginBottom: 14 },
  groupIconEdit: { alignSelf: 'center' },
  groupIconEditImg: { width: 64, height: 64, borderRadius: 32 },
  groupIconEditBadge: {
    position: 'absolute', bottom: -2, right: -2, width: 22, height: 22, borderRadius: 11,
    backgroundColor: colors.ink, borderWidth: 2, borderColor: colors.sand, alignItems: 'center', justifyContent: 'center',
  },
  groupNameRow: { marginTop: 10 },
  groupNameInput: { fontFamily: 'SchibstedGrotesk_800ExtraBold', fontSize: 19, color: colors.ink, textAlign: 'center', padding: 0 },
  membersSubtitle: { fontSize: 13, color: colors.inkSoft, marginTop: 2, textAlign: 'center' },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 6 },
  memberAvatar: { width: 42, height: 42, borderRadius: 21 },
  memberName: { fontFamily: 'HankenGrotesk_700Bold', fontSize: 15, color: colors.ink },
  memberHandle: { fontSize: 13, color: colors.inkSoft, marginTop: 1 },
  });
}
