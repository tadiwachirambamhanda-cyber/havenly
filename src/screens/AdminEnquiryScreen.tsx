import { adminEnquiryGroup, type AdminGroupMember } from '@/lib/groupEnquiryApi';
import React, { useCallback, useMemo, useState } from 'react';
import { View, StyleSheet, ScrollView, ActivityIndicator, Linking } from 'react-native';
import { Text, TextInput } from '@/components/Text';
import { useRoute, useFocusEffect, RouteProp } from '@react-navigation/native';
import * as Clipboard from 'expo-clipboard';
import Icon from '@/components/Icon';
import { supabase } from '@/lib/supabase';
import { withOldDbFallback } from '@/lib/rpcFallback';
import { useTheme } from '@/lib/ThemeContext';
import { useToast } from '@/lib/ToastContext';
import { haptics } from '@/lib/haptics';
import { ADMIN_STATUS_LABEL, ENQUIRY_STATUSES, formatAed, formatMonth, PERIOD_LABEL } from '@/lib/housing';
import { timeAgo } from '@/utils/timeAgo';
import ActionSheet from '@/components/ActionSheet';
import AnimatedPressable from '@/components/AnimatedPressable';
import BackButton from '@/components/BackButton';
import Skeleton from '@/components/Skeleton';
import { radius, spacing } from '@/theme/tokens';
import type { ColorTokens } from '@/theme/tokens';
import type { EnquiryStatus, HousingEnquiry, ResidencePartnerTerms } from '@/types';
import type { RootStackParamList } from '@/navigation/RootNavigator';

const ENQUIRY_DETAIL_SELECT = '*, user:profiles(id, display_name, username, avatar_url, university), residence:residences(id, name, area, photo_urls, provider_name), room_type:room_types(id, name, price_aed, billing_period)';

type Route = RouteProp<RootStackParamList, 'AdminEnquiry'>;

export default function AdminEnquiryScreen() {
  const route = useRoute<Route>();
  const { enquiryId } = route.params;
  const { colors } = useTheme();
  const { showToast } = useToast();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [enquiry, setEnquiry] = useState<HousingEnquiry | null>(null);
  const [terms, setTerms] = useState<ResidencePartnerTerms | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [group, setGroup] = useState<AdminGroupMember[]>([]);
  const [pendingStatus, setPendingStatus] = useState<EnquiryStatus | null>(null);
  const [contractValue, setContractValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [leaveSignedVisible, setLeaveSignedVisible] = useState(false);

  const load = useCallback(async () => {
    // The full row (phone, message, money) comes only through enquiry_full; the direct read is for a database
    // without that function yet.
    const { data } = await withOldDbFallback<{ data: unknown; error: { code?: string } | null }>(
      () => supabase.rpc('enquiry_full', { p_id: enquiryId }).select(ENQUIRY_DETAIL_SELECT).maybeSingle(),
      () => supabase.from('housing_enquiries').select(ENQUIRY_DETAIL_SELECT).eq('id', enquiryId).maybeSingle(),
    );
    const row = data as unknown as HousingEnquiry | null;
    setEnquiry(row);
    if (row?.group_id) {
      adminEnquiryGroup(row.id).then(setGroup).catch(() => setGroup([]));
    } else {
      setGroup([]);
    }
    if (row) {
      const { data: termRow } = await supabase.from('residence_partner_terms').select('*').eq('residence_id', row.residence_id).maybeSingle();
      setTerms(termRow as ResidencePartnerTerms | null);
      setContractValue(row.contract_value_aed != null ? String(Number(row.contract_value_aed)) : '');
    }
    setLoaded(true);
  }, [enquiryId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const selectedStatus = pendingStatus ?? enquiry?.status ?? 'new';
  const parsedContract = Number(contractValue.replace(/[^\d.]/g, ''));
  const feePreview = terms && Number.isFinite(parsedContract) && parsedContract > 0
    ? (parsedContract * Number(terms.referral_fee_percent)) / 100
    : null;

  const saveStatus = () => {
    if (!enquiry) return;
    if (selectedStatus === 'signed' && !(parsedContract > 0)) {
      showToast('Enter the contract value first', 'error');
      return;
    }
    // Moving a signed deal to another status deletes its contract value
    // and fee, so ask first.
    if (enquiry.status === 'signed' && selectedStatus !== 'signed') {
      setLeaveSignedVisible(true);
      return;
    }
    void applyStatus();
  };

  const applyStatus = async () => {
    if (!enquiry) return;
    setSaving(true);
    const { data, error } = await supabase.rpc('set_enquiry_status', {
      enquiry_id_input: enquiry.id,
      status_input: selectedStatus,
      contract_value_input: selectedStatus === 'signed' ? parsedContract : null,
    });
    setSaving(false);
    if (error) {
      showToast(error.message || 'Couldn’t update this enquiry', 'error');
      return;
    }
    haptics.success();
    setEnquiry((prev) => (prev ? { ...prev, ...(data as HousingEnquiry) } : prev));
    setPendingStatus(null);
    showToast(`Marked as ${ADMIN_STATUS_LABEL[selectedStatus].toLowerCase()}`, 'success');
  };

  const togglePaid = async () => {
    if (!enquiry) return;
    const { data, error } = await supabase.rpc('set_referral_fee_paid', { enquiry_id_input: enquiry.id, paid: !enquiry.fee_paid_at });
    if (error) {
      showToast(error.message || 'Couldn’t update payment', 'error');
      return;
    }
    haptics.success();
    setEnquiry((prev) => (prev ? { ...prev, ...(data as HousingEnquiry) } : prev));
  };

  const phoneDigits = (enquiry?.contact_phone ?? '').replace(/[^\d]/g, '');

  const leadSummary = enquiry ? [
    `New Havenly student enquiry for ${enquiry.residence?.name ?? 'your residence'}`,
    group.length > 1 ? `GROUP of ${group.length} students:` : null,
    ...(group.length > 1
      ? group.map((m) => `- ${m.display_name}${m.university ? ` (${m.university})` : ''}: ${m.contact_phone}${m.is_organiser ? ' (started the group)' : ''}`)
      : [
        `Student: ${enquiry.user?.display_name ?? 'Deleted account'}${enquiry.user?.university ? ` (${enquiry.user.university})` : ''}`,
        enquiry.contact_phone ? `Phone: ${enquiry.contact_phone}` : null,
      ]),
    `Type: ${enquiry.kind === 'viewing' ? 'Viewing request' : 'Question'}`,
    enquiry.room_type ? `Room: ${enquiry.room_type.name}` : null,
    `Move-in: ${formatMonth(enquiry.move_in_month)} for ${enquiry.duration_months} months`,
    enquiry.budget_aed ? `Budget: ${formatAed(enquiry.budget_aed)} / year` : null,
    enquiry.preferred_viewing ? `Free for viewing: ${enquiry.preferred_viewing}` : null,
    enquiry.message ? `Message: ${enquiry.message}` : null,
  ].filter(Boolean).join('\n') : '';

  const copyLead = async () => {
    await Clipboard.setStringAsync(leadSummary);
    haptics.success();
    showToast('Lead copied. Paste it to the residence.', 'success');
  };

  if (!loaded) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <BackButton style={styles.back}><Icon name="arrow-left" size={17} color={colors.ink} /></BackButton>
          <Text style={styles.title}>Enquiry</Text>
        </View>
        <View style={{ padding: spacing.lg, gap: 10 }}>
          <Skeleton style={{ height: 90, borderRadius: radius.md }} />
          <Skeleton style={{ height: 140, borderRadius: radius.md }} />
        </View>
      </View>
    );
  }

  if (!enquiry) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <BackButton style={styles.back}><Icon name="arrow-left" size={17} color={colors.ink} /></BackButton>
          <Text style={styles.title}>Enquiry</Text>
        </View>
        <Text style={styles.muted}>This enquiry no longer exists.</Text>
      </View>
    );
  }

  const statusDirty = selectedStatus !== enquiry.status
    || (selectedStatus === 'signed' && (parsedContract || 0) !== Number(enquiry.contract_value_aed ?? 0));

  const detail = (label: string, value: string | null | undefined) => (value ? (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  ) : null);

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
      <View style={styles.header}>
        <BackButton style={styles.back}><Icon name="arrow-left" size={17} color={colors.ink} /></BackButton>
        <Text style={styles.title}>Enquiry</Text>
        <Text style={styles.headerTime}>{timeAgo(enquiry.created_at)}</Text>
      </View>

      {group.length > 1 ? (
        <View style={styles.card}>
          <Text style={styles.cardLabel}>Group of {group.length}</Text>
          <Text style={styles.muted2}>One enquiry, one referral fee for the home. Everyone below follows its status.</Text>
          {group.map((m) => (
            <View key={m.user_id} style={styles.detailRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.detailValue}>{m.display_name}{m.is_organiser ? ' (started it)' : ''}</Text>
                {m.university ? <Text style={styles.muted2}>{m.university}</Text> : null}
              </View>
              <Text style={styles.detailValue}>{m.contact_phone}</Text>
            </View>
          ))}
        </View>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.cardLabel}>Student</Text>
        {enquiry.user ? (
          <>
            <Text style={styles.bigName}>{enquiry.user.display_name}</Text>
            <Text style={styles.muted2}>@{enquiry.user.username}{enquiry.user.university ? ` · ${enquiry.user.university}` : ''}</Text>
          </>
        ) : (
          <>
            <Text style={styles.bigName}>Deleted account</Text>
            <Text style={styles.muted2}>The student deleted their account. This signed deal is kept so the fee can still be invoiced.</Text>
          </>
        )}
        {enquiry.contact_phone ? (
          <>
            <Text style={styles.phone}>{enquiry.contact_phone}</Text>
            <View style={styles.actionRow}>
              <AnimatedPressable style={styles.actionBtn} onPress={() => Linking.openURL(`https://wa.me/${phoneDigits}`)} accessibilityRole="link">
                <Icon name="message-circle" size={14} color={colors.ink} />
                <Text style={styles.actionText}>WhatsApp</Text>
              </AnimatedPressable>
              <AnimatedPressable style={styles.actionBtn} onPress={() => Linking.openURL(`tel:${enquiry.contact_phone?.replace(/\s/g, '')}`)} accessibilityRole="link">
                <Icon name="phone" size={14} color={colors.ink} />
                <Text style={styles.actionText}>Call</Text>
              </AnimatedPressable>
            </View>
          </>
        ) : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardLabel}>Request</Text>
        {detail('Listing', enquiry.residence?.name)}
        {detail('Type', enquiry.kind === 'viewing' ? 'Viewing request' : 'Question')}
        {detail('Room', enquiry.room_type ? `${enquiry.room_type.name} · ${formatAed(enquiry.room_type.price_aed)}/${PERIOD_LABEL[enquiry.room_type.billing_period]}` : 'Not sure yet')}
        {detail('Move-in', `${formatMonth(enquiry.move_in_month)} · ${enquiry.duration_months} months`)}
        {detail('Budget', enquiry.budget_aed ? `${formatAed(enquiry.budget_aed)} / year` : null)}
        {detail('Viewing', enquiry.preferred_viewing)}
        {enquiry.message ? <Text style={styles.message}>“{enquiry.message}”</Text> : null}
        <AnimatedPressable style={styles.copyBtn} onPress={copyLead} accessibilityRole="button">
          <Icon name="copy" size={14} color={colors.sand} />
          <Text style={styles.copyBtnText}>Copy lead for the residence</Text>
        </AnimatedPressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardLabel}>Partner</Text>
        <Text style={styles.partnerName}>{enquiry.residence?.provider_name}</Text>
        {terms ? (
          <>
            {detail('Contact', terms.contact_name)}
            {detail('Email', terms.contact_email)}
            {detail('Phone', terms.contact_phone)}
            {detail('Referral fee', `${Number(terms.referral_fee_percent)}% of contract value`)}
          </>
        ) : (
          <Text style={styles.warn}>This residence has no referral fee yet. Add one in its listing before marking a deal as signed.</Text>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardLabel}>Status</Text>
        <View style={styles.chipGrid}>
          {ENQUIRY_STATUSES.map((s) => {
            const selected = selectedStatus === s;
            return (
              <AnimatedPressable key={s} style={[styles.chip, selected && styles.chipSelected]} onPress={() => { haptics.tap(); setPendingStatus(s); }} accessibilityRole="radio" accessibilityState={{ checked: selected }}>
                <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{ADMIN_STATUS_LABEL[s]}</Text>
              </AnimatedPressable>
            );
          })}
        </View>

        {selectedStatus === 'signed' && (
          <>
            <Text style={styles.inputLabel}>Contract value (AED, whole contract)</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. 42000"
              placeholderTextColor={colors.inkSoft}
              value={contractValue}
              onChangeText={setContractValue}
              keyboardType="decimal-pad"
            />
            {feePreview != null && (
              <Text style={styles.feePreview}>Havenly’s fee: {formatAed(feePreview)} ({Number(terms?.referral_fee_percent)}%)</Text>
            )}
          </>
        )}

        {statusDirty ? (
          <AnimatedPressable style={styles.saveBtn} onPress={saveStatus} disabled={saving} accessibilityRole="button" accessibilityState={{ disabled: saving, busy: saving }} accessibilityLabel="Save status">
            {saving ? <ActivityIndicator color="white" /> : <Text style={styles.saveBtnText}>Save status</Text>}
          </AnimatedPressable>
        ) : null}

        {enquiry.status === 'signed' && enquiry.referral_fee_aed != null && (
          <View style={styles.feeBox}>
            <View style={{ flex: 1 }}>
              <Text style={styles.feeAmount}>{formatAed(Number(enquiry.referral_fee_aed))}</Text>
              <Text style={styles.muted2}>
                {enquiry.fee_paid_at ? `Paid ${timeAgo(enquiry.fee_paid_at)}` : 'Owed by the residence'}
              </Text>
            </View>
            <AnimatedPressable style={[styles.paidBtn, !!enquiry.fee_paid_at && styles.paidBtnActive]} onPress={togglePaid} accessibilityRole="checkbox" accessibilityState={{ checked: !!enquiry.fee_paid_at }} accessibilityLabel="Referral fee paid">
              <Icon name={enquiry.fee_paid_at ? 'check-circle' : 'circle'} size={14} color={colors.ink} />
              <Text style={styles.paidBtnText}>{enquiry.fee_paid_at ? 'Paid' : 'Mark paid'}</Text>
            </AnimatedPressable>
          </View>
        )}
      </View>

      <ActionSheet
        visible={leaveSignedVisible}
        onClose={() => setLeaveSignedVisible(false)}
        title="Change a signed deal?"
        message={`Marking this as ${ADMIN_STATUS_LABEL[selectedStatus].toLowerCase()} deletes its contract value and referral fee. This can't be undone.`}
        actions={[{ label: `Mark as ${ADMIN_STATUS_LABEL[selectedStatus].toLowerCase()}`, destructive: true, onPress: () => { void applyStatus(); } }]}
      />
    </ScrollView>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.sand },
    header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 54, paddingBottom: 12, paddingHorizontal: spacing.lg },
    back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
    title: { flex: 1, fontFamily: 'SchibstedGrotesk_700Bold', fontSize: 24, letterSpacing: -0.4, color: colors.ink },
    headerTime: { fontSize: 13, color: colors.inkSoft },
    muted: { color: colors.inkSoft, textAlign: 'center', marginTop: 80, fontSize: 15 },
    muted2: { fontSize: 13, color: colors.inkSoft, marginTop: 2 },
    card: {
      marginHorizontal: spacing.lg, marginBottom: 12, backgroundColor: colors.white, borderWidth: 1,
      borderColor: colors.line, borderRadius: radius.md, padding: 16,
    },
    cardLabel: {
      fontFamily: 'HankenGrotesk_700Bold', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.72, color: colors.inkSoft, marginBottom: 8,
    },
    bigName: { fontFamily: 'SchibstedGrotesk_700Bold', fontSize: 22, color: colors.ink },
    phone: { fontSize: 17, fontWeight: '700', color: colors.ink, marginTop: 10, fontVariant: ['tabular-nums'] },
    actionRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
    actionBtn: {
      flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, paddingHorizontal: 16,
      borderRadius: 12, borderWidth: 1.5, borderColor: colors.fieldLine,
    },
    actionText: { fontSize: 14, fontWeight: '700', color: colors.ink },
    detailRow: { flexDirection: 'row', gap: 10, paddingVertical: 5 },
    detailLabel: { width: 82, fontSize: 14, color: colors.inkSoft },
    detailValue: { flex: 1, fontSize: 14, fontWeight: '600', color: colors.ink },
    message: { fontSize: 15, color: colors.inkBody, lineHeight: 22, marginTop: 8, fontStyle: 'italic' },
    copyBtn: {
      flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.ink,
      minHeight: 48, borderRadius: 12, marginTop: 14,
    },
    copyBtnText: { color: colors.white, fontWeight: '700', fontSize: 15 },
    partnerName: { fontSize: 16, fontWeight: '700', color: colors.ink, marginBottom: 4 },
    warn: { fontSize: 14, color: colors.errorText, lineHeight: 20 },
    chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: { minHeight: 40, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.fieldLine, backgroundColor: colors.white, justifyContent: 'center' },
    chipSelected: { backgroundColor: colors.ink, borderColor: colors.ink },
    chipText: { fontSize: 14, fontWeight: '500', color: colors.ink },
    chipTextSelected: { color: colors.white, fontWeight: '600' },
    inputLabel: { fontSize: 14, color: colors.inkSoft, marginTop: 14, marginBottom: 6 },
    input: {
      backgroundColor: colors.white, borderWidth: 1, borderColor: colors.fieldLine, borderRadius: 10,
      minHeight: 48, paddingHorizontal: 14, fontSize: 16, color: colors.ink, fontVariant: ['tabular-nums'],
    },
    feePreview: { fontSize: 14, fontWeight: '700', color: colors.ink, marginTop: 8, fontVariant: ['tabular-nums'] },
    saveBtn: { marginTop: 14, backgroundColor: colors.coralFill, minHeight: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    saveBtnText: { color: 'white', fontWeight: '700', fontSize: 16 },
    feeBox: {
      flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14, paddingTop: 14,
      borderTopWidth: 1, borderColor: colors.line,
    },
    feeAmount: { fontFamily: 'SchibstedGrotesk_700Bold', fontSize: 24, color: colors.ink },
    paidBtn: {
      flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 16,
      borderRadius: 12, borderWidth: 1.5, borderColor: colors.fieldLine,
    },
    paidBtnActive: { borderColor: colors.ink, backgroundColor: colors.tintBg },
    paidBtnText: { fontSize: 14, fontWeight: '700', color: colors.ink },
  });
}
