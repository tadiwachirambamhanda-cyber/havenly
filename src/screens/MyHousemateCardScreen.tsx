import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, StyleSheet, ScrollView, Switch, KeyboardAvoidingView, Platform } from 'react-native';
import { Text, TextInput } from '@/components/Text';
import { useNavigation, useRoute, useFocusEffect, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Icon from '@/components/Icon';
import ActionSheet from '@/components/ActionSheet';
import Skeleton from '@/components/Skeleton';
import AnimatedPressable from '@/components/AnimatedPressable';
import { FieldLabel, FormBar, FormHeader, formFieldStyles } from '@/components/FormParts';
import ChoiceSheet, { type Choice } from '@/components/housing/ChoiceSheet';
import { FilterRow, FilterTab, Notice, PrimaryButton, TextButton } from '@/components/housing/parts';
import HousemateCard from '@/components/community/HousemateCard';
import { BOLD } from '@/components/community/ui';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/AuthContext';
import { useTheme } from '@/lib/ThemeContext';
import { useToast } from '@/lib/ToastContext';
import { haptics } from '@/lib/haptics';
import { useConfirmDiscard } from '@/lib/useConfirmDiscard';
import { deleteMyCard, fetchMyCard, saveMyCard } from '@/lib/housematesApi';
import {
  AREA_MAX, LIFESTYLE_OPTIONS, MAX_SPOTS, MAX_TAGS, NOTE_MAX, cardProblem, visibilityExplainer,
  type LifestyleKey, type MyCard,
} from '@/lib/housemates';
import { preferenceSummary } from '@/lib/profilePrefs';
import { spacing } from '@/theme/tokens';
import type { ColorTokens } from '@/theme/tokens';
import type { RootStackParamList } from '@/navigation/RootNavigator';

// The switch's off track, the same warm grey as the other switches (AlertSettings, admin FormParts).
const SWITCH_OFF = '#BDB6A8';
// The "No, any home" choice in the Home sheet.
const ANY_HOME = '__any';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'MyHousemateCard'>;

interface HomeOption { id: string; name: string; area: string }
interface FormValues { active: boolean; area: string; lifestyle: LifestyleKey[]; note: string; homeId: string | null; spots: number }

const sameForm = (a: FormValues, b: FormValues) =>
  a.active === b.active && a.area === b.area && a.note === b.note && a.homeId === b.homeId
  && (a.homeId ? a.spots === b.spots : true) && a.lifestyle.join(',') === b.lifestyle.join(',');

// Keyed by the account, so the form starts fresh if the signed-in account ever changes while it is open.
export default function MyHousemateCardScreen() {
  const { session } = useAuth();
  return <MyHousemateCardForm key={session?.user.id ?? 'signed-out'} />;
}

// The form in the Edit profile look (design/handoff/README.md, "Enquiry" and Edit profile): Cancel / title header,
// labelled fields, one white card of 52 px rows opening a ChoiceSheet, a live preview of the card, and the main
// button fixed at the bottom.
function MyHousemateCardForm() {
  const navigation = useNavigation<Nav>();
  const startHome = useRoute<Route>().params?.residenceId ?? null;
  const { session, profile, isGuest } = useAuth();
  const { colors } = useTheme();
  const { showToast } = useToast();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const field = useMemo(() => formFieldStyles(colors), [colors]);
  const myId = session?.user.id;

  const [loaded, setLoaded] = useState(false);
  const [card, setCard] = useState<MyCard | null>(null);
  const [homes, setHomes] = useState<HomeOption[]>([]);
  const [active, setActive] = useState(true);
  const [area, setArea] = useState('');
  const [lifestyle, setLifestyle] = useState<LifestyleKey[]>([]);
  const [note, setNote] = useState('');
  const [homeId, setHomeId] = useState<string | null>(startHome);
  const [spots, setSpots] = useState(1);
  // What the form held when it was loaded or last saved, so leaving asks only when something changed.
  const [baseline, setBaseline] = useState<FormValues>({ active: true, area: '', lifestyle: [], note: '', homeId: startHome, spots: 1 });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removeConfirm, setRemoveConfirm] = useState(false);
  const [picker, setPicker] = useState<'home' | 'spots' | null>(null);

  const missingPrefs = profile?.budget_aed == null || !profile?.move_in_month;
  const values: FormValues = { active, area, lifestyle, note, homeId, spots };
  // Cancel, swipe back and the hardware back button ask before throwing away changes (saving stays on this screen).
  useConfirmDiscard(loaded && !sameForm(values, baseline));

  useEffect(() => {
    supabase.from('residences').select('id, name, area').eq('is_active', true).eq('listing_type', 'home')
      .then(({ data }) => setHomes((data as HomeOption[]) ?? []));
  }, []);

  const fill = useCallback((v: FormValues) => {
    setActive(v.active); setArea(v.area); setLifestyle(v.lifestyle); setNote(v.note); setHomeId(v.homeId); setSpots(v.spots);
    setBaseline(v);
  }, []);

  useFocusEffect(useCallback(() => {
    if (!myId) return;
    fetchMyCard(myId).then((c) => {
      setCard(c);
      if (c) {
        fill({
          active: c.active, area: c.area ?? '', lifestyle: c.lifestyle, note: c.note ?? '',
          homeId: c.residence_id ?? startHome, spots: c.spots_needed ?? 1,
        });
      }
      setLoaded(true);
    }).catch(() => { setLoaded(true); setError('We could not load your card. Check your connection and try again.'); });
  }, [myId, startHome, fill]));

  const toggleTag = (k: LifestyleKey) => {
    haptics.tap();
    setLifestyle((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : prev.length >= MAX_TAGS ? prev : [...prev, k]));
  };

  const save = async () => {
    setError(null);
    if (!myId) return;
    if (isGuest) return setError('Demo mode shows this screen only. Make an account to publish a card.');
    if (missingPrefs) return setError('Set your monthly budget and move-in month in Edit profile first.');
    const problem = cardProblem({ area, lifestyle, note, residenceId: homeId, spots: homeId ? spots : null });
    if (problem) return setError(problem);
    const sent = { ...values };
    setSaving(true);
    try {
      await saveMyCard(myId, { area, lifestyle, note, residenceId: homeId, spots: homeId ? spots : null }, active);
      haptics.success();
      setBaseline(sent);
      const fresh = await fetchMyCard(myId);
      setCard(fresh);
      showToast(fresh?.status === 'approved' ? 'Saved' : 'Saved. The team checks new cards before they appear.');
    } catch (e) {
      const msg = e && typeof e === 'object' && 'message' in e ? String((e as { message: string }).message) : '';
      setError(msg || 'We could not save your card. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!myId) return;
    try {
      await deleteMyCard(myId);
      setCard(null);
      fill({ active, area: '', lifestyle: [], note: '', homeId: null, spots: 1 });
      showToast('Your card was removed.');
    } catch {
      showToast('Couldn’t remove your card. Try again.', 'error');
    }
  };

  const statusNotice = () => {
    if (!card) return null;
    if (card.status === 'approved') return <Notice kind="note">{card.active ? 'Your card is live on the board.' : 'Your card is approved but switched off, so nobody sees it.'}</Notice>;
    if (card.status === 'hidden') return <Notice>{`The team hid your card${card.review_note ? `: ${card.review_note}` : '.'} Edit it and save to send it back for review.`}</Notice>;
    return <Notice kind="note">Waiting for the team to check your card. It appears on the board once approved.</Notice>;
  };

  const leave = () => navigation.goBack();

  if (!loaded) {
    return (
      <View style={styles.container}>
        <FormHeader title="My housemate card" onCancel={leave} />
        <View style={styles.content} accessibilityLabel="Loading your card">
          <Skeleton style={{ height: 16, width: '40%', marginTop: 16 }} />
          <Skeleton style={{ height: 220, borderRadius: 22, marginTop: 12 }} />
          <Skeleton style={{ height: 52, borderRadius: 16, marginTop: 20 }} />
          <Skeleton style={{ height: 156, borderRadius: 20, marginTop: 20 }} />
        </View>
      </View>
    );
  }

  const prefs = profile ? preferenceSummary(profile) : null;
  const homeName = homeId ? homes.find((h) => h.id === homeId)?.name ?? 'This home' : null;
  const previewCard = {
    user_id: myId ?? 'me',
    display_name: profile?.display_name || 'You',
    university: profile?.university ?? null,
    gender: profile?.gender ?? null,
    budget_aed: profile?.budget_aed ?? null,
    move_in_month: profile?.move_in_month ?? null,
    area: area.trim() || null,
    lifestyle,
    note: note.trim() || null,
    residence_id: homeId,
    residence_name: homeName,
    spots_needed: homeId ? spots : null,
  };

  const homeChoices: Choice[] = [{ key: ANY_HOME, label: 'No, any home' }, ...homes.map((h) => ({ key: h.id, label: h.name }))];
  // A home passed in from a listing that is not in the list (for example no longer active) still shows as chosen.
  if (homeId && !homes.some((h) => h.id === homeId)) homeChoices.push({ key: homeId, label: homeName ?? 'This home' });
  const spotChoices: Choice[] = Array.from({ length: MAX_SPOTS }, (_, i) => ({ key: String(i + 1), label: String(i + 1) }));
  const sheet = picker === 'home'
    ? { title: 'Looking for housemates for', choices: homeChoices, selected: homeId ?? ANY_HOME, choose: (k: string) => setHomeId(k === ANY_HOME ? null : k) }
    : picker === 'spots'
      ? { title: 'Housemates I still need', choices: spotChoices, selected: String(spots), choose: (k: string) => setSpots(Number(k)) }
      : null;

  const choiceRow = (key: 'home' | 'spots', label: string, value: string) => (
    <AnimatedPressable
      key={key}
      onPress={() => setPicker(key)}
      dimTo={0.55} scaleTo={1}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}`}
      accessibilityHint="Opens the choices"
      style={[styles.row, styles.rowDivider]}
    >
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue} numberOfLines={1}>{value}</Text>
      <Icon name="chevron-right" size={14} color={colors.fieldLine} />
    </AnimatedPressable>
  );

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <FormHeader title="My housemate card" onCancel={leave} />

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {card ? <View style={styles.group}>{statusNotice()}</View> : null}

        {missingPrefs ? (
          <View style={[styles.group, { gap: 4 }]}>
            <Notice>Your card shows your budget and move-in month. Set them first.</Notice>
            <TextButton label="Edit profile" onPress={() => navigation.navigate('EditProfile')} />
          </View>
        ) : (
          <Text style={styles.fromProfile}>From your profile: {prefs}</Text>
        )}

        <Text style={styles.sectionLabel} accessibilityRole="header">How others see it</Text>
        <HousemateCard card={previewCard} avatarUrl={profile?.avatar_url} preview style={styles.preview} />

        <View style={styles.card}>
          <View style={styles.row}>
            <View style={{ flex: 1, paddingVertical: 8 }}>
              <Text style={styles.switchTitle}>Show my card on the board</Text>
              <Text style={styles.switchHint}>Switch off any time and nobody sees it.</Text>
            </View>
            <Switch
              value={active}
              onValueChange={(v) => { haptics.tap(); setActive(v); }}
              trackColor={{ false: SWITCH_OFF, true: colors.coralFill }}
              thumbColor="#FFFFFF"
              {...({ activeThumbColor: '#FFFFFF' } as object)}
              accessibilityLabel="Show my card on the board"
            />
          </View>
          {homes.length > 0 || homeId ? choiceRow('home', 'Housemates for a home', homeName ?? 'No, any home') : null}
          {homeId ? choiceRow('spots', 'Housemates I still need', String(spots)) : null}
        </View>
        {homes.length === 0 && !homeId ? <Text style={styles.hint}>No whole homes are listed yet.</Text> : null}

        <View style={styles.group}>
          <FieldLabel>Area you want to live in</FieldLabel>
          <TextInput
            style={[field.field, field.input]}
            value={area}
            onChangeText={setArea}
            placeholder="For example Dubai Marina"
            placeholderTextColor={colors.inkSoft}
            maxLength={AREA_MAX}
            accessibilityLabel="Area you want to live in"
          />
        </View>

        <View style={styles.group}>
          <FieldLabel right={<Text style={styles.count}>{`${lifestyle.length} of ${MAX_TAGS}`}</Text>}>{`About me (pick up to ${MAX_TAGS})`}</FieldLabel>
          <FilterRow scroll={false} style={styles.tags}>
            {LIFESTYLE_OPTIONS.map((o) => (
              <FilterTab key={o.key} label={o.label} selected={lifestyle.includes(o.key)} check onPress={() => toggleTag(o.key)} />
            ))}
          </FilterRow>
        </View>

        <View style={styles.group}>
          <FieldLabel right={<Text style={styles.count} accessibilityLabel={`${note.length} of ${NOTE_MAX} characters`}>{note.length} / {NOTE_MAX}</Text>}>A short note (optional)</FieldLabel>
          <TextInput
            style={[field.field, field.input, styles.noteInput]}
            value={note}
            onChangeText={setNote}
            multiline
            placeholder="Your course, your routine, what you are looking for"
            placeholderTextColor={colors.inkSoft}
            maxLength={NOTE_MAX}
            accessibilityLabel="A short note"
          />
          <Text style={styles.hint}>Do not put a phone number or email here. People message you through Havenly first.</Text>
        </View>

        <View style={styles.group}>
          <FieldLabel>Who will see my card</FieldLabel>
          <Notice kind="note">{visibilityExplainer(profile?.gender, profile?.housemate_pref)}</Notice>
          <TextButton label="Change gender or who I would live with" onPress={() => navigation.navigate('EditProfile')} style={{ marginTop: 4 }} />
        </View>

        <Text style={styles.legal}>
          Housemates are for friends and students taking a whole home together on one lease, with the landlord’s agreement. Havenly does not
          list bed spaces or sublets. You must be 18 or over.
        </Text>

        {card ? (
          <TextButton label="Remove my card" onPress={() => setRemoveConfirm(true)} color={colors.errorText} style={styles.remove} />
        ) : null}
      </ScrollView>

      <FormBar>
        {error ? <Notice style={{ marginBottom: 10 }}>{error}</Notice> : null}
        <PrimaryButton label={card ? 'Save' : 'Post my card'} onPress={save} loading={saving} />
      </FormBar>

      <ChoiceSheet
        visible={sheet != null}
        title={sheet?.title ?? ''}
        choices={sheet?.choices ?? []}
        selectedKey={sheet?.selected ?? null}
        onChoose={(key) => { haptics.tap(); sheet?.choose(key); }}
        onClose={() => setPicker(null)}
      />
      <ActionSheet
        visible={removeConfirm}
        onClose={() => setRemoveConfirm(false)}
        title="Remove your card?"
        message="It disappears from the board. You can make a new one later."
        actions={[{ label: 'Remove card', destructive: true, onPress: remove }]}
      />
    </KeyboardAvoidingView>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.sand },
    content: { paddingHorizontal: spacing.lg, paddingBottom: 32, width: '100%', maxWidth: 680, alignSelf: 'center' },
    group: { marginTop: 16 },
    fromProfile: { fontSize: 14, lineHeight: 20, color: colors.inkBody, marginTop: 16 },
    sectionLabel: {
      fontFamily: BOLD, fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.6, color: colors.inkSoft, marginTop: 24, marginBottom: 10,
    },
    preview: { marginHorizontal: 0, marginBottom: 0 },
    card: {
      marginTop: 20, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, borderRadius: 20, paddingHorizontal: 14,
    },
    row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
    rowDivider: { borderTopWidth: 1, borderTopColor: colors.line },
    rowLabel: { flex: 1, fontSize: 14, color: colors.inkSoft },
    rowValue: { flexShrink: 1, maxWidth: '60%', fontFamily: BOLD, fontSize: 14, color: colors.ink, textAlign: 'right' },
    switchTitle: { fontFamily: BOLD, fontSize: 15, color: colors.ink },
    switchHint: { fontSize: 13, color: colors.inkSoft, marginTop: 2, lineHeight: 18 },
    hint: { fontSize: 13, color: colors.inkSoft, marginTop: 6, lineHeight: 18 },
    count: { fontSize: 13, color: colors.inkSoft },
    tags: { marginHorizontal: -spacing.lg },
    noteInput: { minHeight: 96, paddingTop: 14, paddingBottom: 14, textAlignVertical: 'top' },
    legal: { fontSize: 12.5, lineHeight: 18, color: colors.inkMuted, marginTop: 22 },
    remove: { alignSelf: 'center', marginTop: 14 },
  });
}
