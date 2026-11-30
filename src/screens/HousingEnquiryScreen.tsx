import { usableMoveIn } from '@/lib/profilePrefs';
import { groupErrorMessage } from '@/lib/groupEnquiry';
import React, { useEffect, useMemo, useState } from 'react';
import { View, StyleSheet, ScrollView, KeyboardAvoidingView, Platform } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, TextInput } from '@/components/Text';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/AuthContext';
import { useTheme } from '@/lib/ThemeContext';
import { haptics } from '@/lib/haptics';
import { useConfirmDiscard } from '@/lib/useConfirmDiscard';
import { formatAed, formatMonth, PERIOD_LABEL, upcomingMonths } from '@/lib/housing';
import AnimatedPressable from '@/components/AnimatedPressable';
import Icon from '@/components/Icon';
import PhotoPlaceholder from '@/components/PhotoPlaceholder';
import { FilterRow, FilterTab, Notice, PrimaryButton } from '@/components/housing/parts';
import ChoiceSheet, { type Choice } from '@/components/housing/ChoiceSheet';
import { barPriceNote, priceInfo } from '@/components/housing/listingModel';
import { spacing } from '@/theme/tokens';
import type { ColorTokens } from '@/theme/tokens';
import type { EnquiryKind, Residence } from '@/types';
import type { RootStackParamList } from '@/navigation/RootNavigator';

type Route = RouteProp<RootStackParamList, 'HousingEnquiry'>;

const DURATIONS = [3, 6, 10, 12];
const VIEWING_TIMES = ['Weekday mornings', 'Weekday evenings', 'Weekends', 'Any time'];
const PHONE_RE = /^\+?[\d\s()-]{8,20}$/;
const ANY_ROOM = 'any';

type Picker = 'room' | 'moveIn' | 'duration' | 'viewing';

export default function HousingEnquiryScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<Route>();
  const { residenceId, groupId } = route.params;
  const { session, profile } = useAuth();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const myId = session?.user.id;
  const months = useMemo(() => upcomingMonths(9), []);

  const [residence, setResidence] = useState<Residence | null>(null);
  const [kind, setKind] = useState<EnquiryKind>(route.params.kind);
  const [roomTypeId, setRoomTypeId] = useState<string | null>(null);
  // Start from what the student saved on their profile (budget and move-in month), if anything.
  // The profile budget is per month; this form asks for the budget per year, so it is multiplied by 12.
  const savedBudget = profile?.budget_aed != null ? String(profile.budget_aed * 12) : '';
  const initialMoveIn = usableMoveIn(profile?.move_in_month, months) ?? months[1];
  const [moveIn, setMoveIn] = useState<string>(initialMoveIn);
  const [duration, setDuration] = useState(12);
  const [budget, setBudget] = useState(savedBudget);
  const [phone, setPhone] = useState('');
  // The number filled in from the last enquiry is not a change the student made.
  const [prefilledPhone, setPrefilledPhone] = useState('');
  const [viewingTime, setViewingTime] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [groupSize, setGroupSize] = useState<number | null>(null);
  const [picker, setPicker] = useState<Picker | null>(null);

  useEffect(() => {
    supabase.from('residences').select('*, room_types(*)').eq('id', residenceId).maybeSingle()
      .then(({ data, error: loadErr }) => {
        if (loadErr) setLoadError(true);
        else setResidence(data as Residence | null);
      });
    // Saves retyping a phone number on every enquiry after the first.
    if (myId) {
      supabase.from('housing_enquiries').select('contact_phone').eq('user_id', myId)
        .order('created_at', { ascending: false }).limit(1)
        .then(({ data }) => {
          const last = (data as { contact_phone: string }[] | null)?.[0]?.contact_phone;
          if (last) { setPhone((cur) => cur || last); setPrefilledPhone(last); }
        });
    }
    // For a group enquiry: how many people the team will see (members can read who is in their group).
    if (groupId) {
      supabase.from('enquiry_group_members').select('user_id', { count: 'exact', head: true }).eq('group_id', groupId)
        .then(({ count }) => setGroupSize(count ?? null));
    }
  }, [residenceId, myId, groupId]);

  const allowLeave = useConfirmDiscard(!sent && (
    message.trim() !== '' || budget.trim() !== savedBudget || moveIn !== initialMoveIn || duration !== 12
    || roomTypeId !== null || viewingTime !== null || kind !== route.params.kind || phone.trim() !== prefilledPhone
  ));

  const availableRooms = (residence?.room_types ?? []).filter((r) => r.is_available);

  const send = async () => {
    setError(null);
    if (!myId) return;
    const cleanPhone = phone.trim();
    if (!PHONE_RE.test(cleanPhone)) return setError('Add a phone or WhatsApp number so the residence can reach you, e.g. +971 50 123 4567.');
    if (kind === 'question' && !message.trim()) return setError('Write your question so the residence knows what to answer.');
    if (kind === 'viewing' && !viewingTime) return setError('Pick when you’re free for a viewing.');
    let budgetValue: number | null = null;
    if (budget.trim()) {
      const cleanBudget = budget.trim();
      // Whole AED only: digits, or digits grouped with commas. A minus sign or decimal is refused, not rewritten.
      budgetValue = /^(\d+|\d{1,3}(,\d{3})+)$/.test(cleanBudget) ? Number(cleanBudget.replace(/,/g, '')) : NaN;
      if (!Number.isFinite(budgetValue) || budgetValue <= 0 || budgetValue > 10_000_000) return setError('Budget should be a number in AED per year, e.g. 45000.');
    }

    setSending(true);
    const { error: insertError } = await supabase.from('housing_enquiries').insert({
      user_id: myId,
      residence_id: residenceId,
      room_type_id: roomTypeId,
      kind,
      move_in_month: moveIn,
      duration_months: duration,
      budget_aed: budgetValue,
      contact_phone: cleanPhone,
      message: message.trim() || null,
      preferred_viewing: kind === 'viewing' ? viewingTime : null,
      group_id: groupId ?? null,
    });
    setSending(false);

    if (insertError) {
      setError(groupId ? groupErrorMessage(insertError, 'Couldn’t send your group enquiry. Check your connection and try again.') : 'Couldn’t send your enquiry. Check your connection and try again.');
      return;
    }
    haptics.success();
    setSent(true);
    allowLeave();
    // Replaces this form with a confirmation that says what happens next;
    // going back from there returns to the residence.
    navigation.replace('HousingEnquirySent', { residenceName: residence?.name ?? 'the residence', kind, moveIn, groupSize: groupId ? groupSize ?? undefined : undefined });
  };

  // The choices behind each row of the card: the same options the form has always offered.
  const pickers: Record<Picker, { title: string; choices: Choice[]; selected: string | null; choose: (key: string) => void }> = {
    room: {
      title: 'Room',
      choices: [
        { key: ANY_ROOM, label: 'Not sure yet' },
        ...availableRooms.map((r) => ({ key: r.id, label: `${r.name} · ${formatAed(r.price_aed)}/${PERIOD_LABEL[r.billing_period]}` })),
      ],
      selected: roomTypeId ?? ANY_ROOM,
      choose: (key) => setRoomTypeId(key === ANY_ROOM ? null : key),
    },
    moveIn: {
      title: 'Moving in',
      choices: months.map((m) => ({ key: m, label: formatMonth(m) })),
      selected: moveIn,
      choose: setMoveIn,
    },
    duration: {
      title: 'Staying for',
      choices: DURATIONS.map((d) => ({ key: String(d), label: `${d} months` })),
      selected: String(duration),
      choose: (key) => setDuration(Number(key)),
    },
    viewing: {
      title: 'Free for a viewing',
      choices: VIEWING_TIMES.map((t) => ({ key: t, label: t })),
      selected: viewingTime,
      choose: setViewingTime,
    },
  };

  const chosenRoom = availableRooms.find((r) => r.id === roomTypeId);
  const rows: { key: Picker; label: string; value: string | null }[] = [
    ...(availableRooms.length > 0 ? [{ key: 'room' as const, label: 'Room', value: chosenRoom?.name ?? 'Not sure yet' }] : []),
    { key: 'moveIn', label: 'Moving in', value: formatMonth(moveIn) },
    { key: 'duration', label: 'Staying for', value: `${duration} months` },
    ...(kind === 'viewing' ? [{ key: 'viewing' as const, label: 'Free for a viewing', value: viewingTime }] : []),
  ];

  const photo = residence?.photo_urls?.[0];
  const price = residence ? priceInfo(residence).now : null;
  const priceLine = residence ? (price != null ? `${formatAed(price)} ${barPriceNote(residence)}` : 'Price on request') : null;
  const sheet = picker ? pickers[picker] : null;

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <AnimatedPressable onPress={() => navigation.goBack()} dimTo={0.55} style={styles.headerSide} accessibilityRole="button" accessibilityLabel="Cancel">
          <Text style={styles.headerBtn}>Cancel</Text>
        </AnimatedPressable>
        <Text style={styles.headerTitle} numberOfLines={1} accessibilityRole="header">{kind === 'viewing' ? 'Book a viewing' : 'Ask a question'}</Text>
        <View style={styles.headerSide} />
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
        <View style={styles.place} accessible accessibilityLabel={residence ? `${residence.name}. ${priceLine}` : 'Loading the place'}>
          {photo ? (
            <Image source={{ uri: photo }} style={styles.thumb} contentFit="cover" accessible={false} />
          ) : (
            <PhotoPlaceholder icon="home" style={styles.thumb} />
          )}
          <View style={{ flex: 1 }}>
            <Text style={styles.placeName} numberOfLines={2}>{residence?.name ?? (loadError ? 'This place' : 'Loading…')}</Text>
            {priceLine ? <Text style={styles.placePrice} numberOfLines={2}>{priceLine}</Text> : null}
          </View>
        </View>

        {loadError ? <Notice style={styles.noticeGap}>We could not load this place. You can still send your enquiry, or go back and try again.</Notice> : null}

        {groupId ? (
          <View style={styles.noticeGap}>
            <Notice kind="note">
              {groupSize ? `Sending for your group of ${groupSize}.` : 'Sending for your group.'} The team will see every member’s name, university and phone number, and everyone in the group will follow this enquiry and can see what you write here, including your phone number.
            </Notice>
          </View>
        ) : null}

        <FilterRow scroll={false} style={{ marginTop: 14 }}>
          {(['viewing', 'question'] as EnquiryKind[]).map((k) => (
            <FilterTab
              key={k}
              label={k === 'viewing' ? 'Book a viewing' : 'Ask a question'}
              selected={kind === k}
              onPress={() => { haptics.tap(); setKind(k); }}
            />
          ))}
        </FilterRow>

        <View style={styles.card}>
          {rows.map((row, i) => (
            <AnimatedPressable
              key={row.key}
              onPress={() => setPicker(row.key)}
              dimTo={0.55} scaleTo={1}
              accessibilityRole="button"
              accessibilityLabel={`${row.label}, ${row.value ?? 'not chosen yet'}`}
              accessibilityHint="Opens the choices"
              style={[styles.row, i > 0 && styles.rowDivider]}
            >
              <Text style={styles.rowLabel}>{row.label}</Text>
              <Text style={[styles.rowValue, row.value == null && styles.rowValueEmpty]} numberOfLines={1}>{row.value ?? 'Choose'}</Text>
              <Icon name="chevron-right" size={14} color={colors.fieldLine} />
            </AnimatedPressable>
          ))}
        </View>

        <Text style={styles.sectionLabel}>Phone or WhatsApp</Text>
        <TextInput
          style={styles.fieldInput}
          placeholder="+971 50 123 4567"
          placeholderTextColor={colors.inkSoft}
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          autoComplete="tel"
          maxLength={20}
          accessibilityLabel="Phone or WhatsApp"
        />

        <Text style={styles.sectionLabel}>Budget per year (optional)</Text>
        <TextInput
          style={styles.fieldInput}
          placeholder="e.g. 45000"
          placeholderTextColor={colors.inkSoft}
          value={budget}
          onChangeText={setBudget}
          keyboardType="number-pad"
          maxLength={9}
          accessibilityLabel="Budget per year, optional"
        />

        <Text style={styles.sectionLabel}>{kind === 'question' ? 'Your question' : 'Anything else (optional)'}</Text>
        <TextInput
          style={styles.bodyInput}
          placeholder={kind === 'question' ? 'e.g. Is there a shuttle to my campus?' : 'e.g. I’d like to see a twin room'}
          placeholderTextColor={colors.inkSoft}
          value={message}
          onChangeText={setMessage}
          multiline
          maxLength={600}
          accessibilityLabel={kind === 'question' ? 'Your question' : 'Anything else, optional'}
        />

        <Text style={styles.consent}>
          We’ll share your name, phone number and these details with {residence?.provider_name ?? 'the residence'} so they can contact you. Havenly is free for students.
        </Text>
      </ScrollView>

      <View style={[styles.bar, { paddingBottom: insets.bottom + 12 }]}>
        {error ? <Notice style={{ marginBottom: 10 }}>{error}</Notice> : null}
        <PrimaryButton
          label={kind === 'viewing' ? 'Send viewing request' : 'Send question'}
          onPress={send}
          loading={sending}
        />
        <Text style={styles.barNote}>Havenly passes your name, phone and these details to the residence.</Text>
      </View>

      <ChoiceSheet
        visible={sheet != null}
        title={sheet?.title ?? ''}
        choices={sheet?.choices ?? []}
        selectedKey={sheet?.selected ?? null}
        onChoose={(key) => { haptics.tap(); sheet?.choose(key); }}
        onClose={() => setPicker(null)}
      />
    </KeyboardAvoidingView>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.sand },
    header: {
      flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8,
      paddingHorizontal: spacing.lg, paddingBottom: 6,
    },
    headerSide: { width: 64, minHeight: 44, justifyContent: 'center' },
    headerBtn: { fontFamily: 'HankenGrotesk_700Bold', fontSize: 15, color: colors.coral },
    headerTitle: { flex: 1, textAlign: 'center', fontFamily: 'HankenGrotesk_700Bold', fontSize: 16, color: colors.ink },
    place: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: spacing.lg, paddingTop: 8 },
    thumb: { width: 56, height: 56, borderRadius: 14 },
    placeName: { fontFamily: 'SchibstedGrotesk_800ExtraBold', fontSize: 16, lineHeight: 21, letterSpacing: -0.2, color: colors.ink },
    placePrice: { fontSize: 13, lineHeight: 18, color: colors.inkSoft, marginTop: 2 },
    card: {
      marginHorizontal: spacing.lg, marginTop: 16, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line,
      borderRadius: 20, paddingHorizontal: 14,
    },
    row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
    rowDivider: { borderTopWidth: 1, borderTopColor: colors.line },
    rowLabel: { flex: 1, fontSize: 14, color: colors.inkSoft },
    rowValue: { flexShrink: 1, maxWidth: '60%', fontFamily: 'HankenGrotesk_700Bold', fontSize: 14, color: colors.ink, textAlign: 'right' },
    rowValueEmpty: { color: colors.coral },
    sectionLabel: {
      fontFamily: 'HankenGrotesk_700Bold', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.6, color: colors.inkSoft,
      paddingHorizontal: spacing.lg, paddingTop: 20, paddingBottom: 8,
    },
    fieldInput: {
      marginHorizontal: spacing.lg, backgroundColor: colors.white, borderWidth: 1,
      borderColor: colors.fieldLine, borderRadius: 16, paddingHorizontal: 14, height: 52, fontSize: 16, color: colors.ink,
    },
    bodyInput: {
      marginHorizontal: spacing.lg, minHeight: 90, backgroundColor: colors.white, borderWidth: 1,
      borderColor: colors.fieldLine, borderRadius: 16, padding: 14, fontSize: 16, color: colors.ink, textAlignVertical: 'top',
    },
    consent: { fontSize: 13, color: colors.inkMuted, lineHeight: 18, paddingHorizontal: spacing.lg, marginTop: spacing.lg },
    noticeGap: { marginHorizontal: spacing.lg, marginTop: 14 },
    bar: { backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.line, paddingHorizontal: 16, paddingTop: 12 },
    barNote: { fontSize: 12, lineHeight: 16, color: colors.inkSoft, textAlign: 'center', marginTop: 8 },
  });
}
