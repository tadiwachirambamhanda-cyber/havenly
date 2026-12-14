import React, { useMemo, useState } from 'react';
import { View, StyleSheet, ScrollView, KeyboardAvoidingView, Platform } from 'react-native';
import { Text, TextInput } from '@/components/Text';
import AnimatedPressable from '@/components/AnimatedPressable';
import { useNavigation } from '@react-navigation/native';
import { FieldLabel, FormBar, FormHeader, formFieldStyles } from '@/components/FormParts';
import ChoiceSheet, { type Choice } from '@/components/housing/ChoiceSheet';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import InitialsAvatar from '@/components/InitialsAvatar';
import Icon from '@/components/Icon';
import { supabase } from '@/lib/supabase';
import { photoSizeProblem, photoType } from '@/lib/community';
import { useAuth } from '@/lib/AuthContext';
import { useTheme } from '@/lib/ThemeContext';
import { useToast } from '@/lib/ToastContext';
import { haptics } from '@/lib/haptics';
import { useConfirmDiscard } from '@/lib/useConfirmDiscard';
import { spacing } from '@/theme/tokens';
import type { ColorTokens } from '@/theme/tokens';
import UniversityPickerModal from '@/components/UniversityPickerModal';
import { Notice, PrimaryButton, TextButton } from '@/components/housing/parts';
import { upcomingMonths, formatMonth } from '@/lib/housing';
import { saveOwnRow } from '@/lib/ownRow';
import { HOUSEMATE_PREF_OPTIONS, parseBudget, type HousematePref } from '@/lib/profilePrefs';
import { KIND_OPTIONS, type KindChoice } from '@/lib/firstOpen';
import { saveAccountKind, useAccountKind } from '@/lib/firstOpenStore';

// A bio is a line or two on the profile and the housemate card.
const BIO_MAX = 300;
// The "Not set" choice in each sheet: the same as tapping a chosen chip again used to do.
const NONE = '__none';
const GENDER_OPTIONS = [{ key: 'female', label: 'Woman' }, { key: 'male', label: 'Man' }] as const;

type Picker = 'moveIn' | 'kind' | 'gender' | 'housemates';

export default function EditProfileScreen() {
  const navigation = useNavigation();
  const { session, profile, refreshProfile, isGuest } = useAuth();
  const { colors } = useTheme();
  const { showToast } = useToast();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const field = useMemo(() => formFieldStyles(colors), [colors]);

  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [username, setUsername] = useState(profile?.username ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [university, setUniversity] = useState(profile?.university ?? '');
  const [avatarUri, setAvatarUri] = useState<string | null>(profile?.avatar_url ?? null);
  const [avatarMime, setAvatarMime] = useState<string | null>(null);
  const [newAvatarPicked, setNewAvatarPicked] = useState(false);
  const [budgetText, setBudgetText] = useState(profile?.budget_aed != null ? String(profile.budget_aed) : '');
  const [moveIn, setMoveIn] = useState<string | null>(profile?.move_in_month ?? null);
  const [housemates, setHousemates] = useState<HousematePref | null>(profile?.housemate_pref ?? null);
  const [gender, setGender] = useState<'female' | 'male' | null>(profile?.gender ?? null);
  // Kind of place is kept on this phone only (no database column). `undefined` = not changed here yet.
  const savedKind = useAccountKind(session?.user.id);
  const [kindPick, setKindPick] = useState<KindChoice | null | undefined>(undefined);
  const kind = kindPick === undefined ? savedKind ?? null : kindPick;
  const months = useMemo(() => upcomingMonths(12), []);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [universityPickerVisible, setUniversityPickerVisible] = useState(false);
  const [picker, setPicker] = useState<Picker | null>(null);

  const allowLeave = useConfirmDiscard(!saved && (
    displayName !== (profile?.display_name ?? '')
    || username !== (profile?.username ?? '')
    || bio !== (profile?.bio ?? '')
    || university !== (profile?.university ?? '')
    || newAvatarPicked
    || budgetText.trim() !== (profile?.budget_aed != null ? String(profile.budget_aed) : '')
    || moveIn !== (profile?.move_in_month ?? null)
    || housemates !== (profile?.housemate_pref ?? null)
    || gender !== (profile?.gender ?? null)
    || kind !== (savedKind ?? null)
  ));

  const pickAvatar = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8, allowsEditing: true, aspect: [1, 1] });
    if (!result.canceled) {
      setAvatarUri(result.assets[0].uri);
      setAvatarMime(result.assets[0].mimeType ?? null);
      setNewAvatarPicked(true);
    }
  };

  const save = async () => {
    setError(null);
    if (!session?.user) return;
    if (!displayName.trim()) { setError('Add a display name.'); return; }
    if (!username.trim()) { setError('Add a username.'); return; }
    const budget = parseBudget(budgetText);
    if (budget.error) { setError(budget.error); return; }

    setSaving(true);
    try {
      let avatarUrl = profile?.avatar_url ?? null;
      if (newAvatarPicked && avatarUri) {
        // The store takes JPEG, PNG, WebP or HEIC up to 5 MB. The type comes from the picked file (on the web
        // the picked file is a data: link with no extension).
        const type = photoType(avatarMime, avatarUri);
        if (!type) throw new Error('Photos must be JPEG, PNG, WebP or HEIC.');
        const path = `${session.user.id}/${Date.now()}.${type.ext}`;
        const arrayBuffer = await fetch(avatarUri).then((r) => r.arrayBuffer());
        const tooBig = photoSizeProblem(arrayBuffer.byteLength);
        if (tooBig) throw new Error(tooBig);
        const { error: uploadError } = await supabase.storage.from('avatars').upload(path, arrayBuffer, {
          contentType: type.contentType,
        });
        if (uploadError) throw uploadError;
        avatarUrl = supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
      }

      const { error: updateError } = await supabase.from('profiles').update({
        display_name: displayName.trim(),
        username: username.trim(),
        bio: bio.trim() || null,
        university: university.trim() || null,
        avatar_url: avatarUrl,
      }).eq('id', session.user.id);

      if (updateError) {
        if (updateError.code === '23505') throw new Error('That username is already taken.');
        throw updateError;
      }

      // Budget, move-in month, housemate preference and gender are private: they have their own table.
      try {
        await saveOwnRow('profile_private', session.user.id, {
          budget_aed: budget.value,
          move_in_month: moveIn,
          housemate_pref: housemates,
          gender,
        });
      } catch (privateError) {
        // The name, bio, photo and university were already saved above; say so, and let the student try again.
        console.error('Failed to save private profile fields:', privateError);
        try { await refreshProfile(); } catch { /* the message below is what matters; a failed refresh must not replace it */ }
        setError('Your name, photo and university were saved, but your housing details were not. Tap Save to try again.');
        return;
      }

      // Demo mode keeps nothing, not even on the phone.
      if (!isGuest && kindPick !== undefined) await saveAccountKind(session.user.id, kindPick ?? undefined);
      await refreshProfile();
      haptics.success();
      setSaved(true);
      allowLeave();
      navigation.goBack();
      showToast('Profile updated');
    } catch (e) {
      // Supabase/PostgREST errors are plain objects with a `message` field,
      // not real Error instances — `e instanceof Error` misses them and was
      // masking the actual failure behind a generic message.
      const message = e instanceof Error ? e.message : (e && typeof e === 'object' && 'message' in e ? String(e.message) : 'Failed to save profile.');
      setError(message);
      console.error('Failed to save profile:', e);
    } finally {
      setSaving(false);
    }
  };

  // The choices behind each row of the "looking for" card: the same options the chips offered, plus "Not set".
  const none = (label = 'Not set'): Choice => ({ key: NONE, label });
  const pickers: Record<Picker, { title: string; choices: Choice[]; selected: string; choose: (key: string | null) => void }> = {
    moveIn: {
      title: 'Move in from',
      choices: [...months.map((m) => ({ key: m, label: formatMonth(m) })), none()],
      selected: moveIn ?? NONE,
      choose: setMoveIn,
    },
    kind: {
      title: 'Kind of place',
      // No "Not set" here: the list already ends with "Not sure", which means the same thing.
      choices: KIND_OPTIONS.map((o) => ({ key: o.key, label: o.label })),
      selected: kind ?? NONE,
      choose: (key) => setKindPick(key as KindChoice | null),
    },
    gender: {
      title: 'My gender',
      choices: [...GENDER_OPTIONS.map((o) => ({ key: o.key, label: o.label })), none('Prefer not to say')],
      selected: gender ?? NONE,
      choose: (key) => setGender(key as 'female' | 'male' | null),
    },
    housemates: {
      title: 'I would live with',
      choices: [...HOUSEMATE_PREF_OPTIONS.map((o) => ({ key: o.key, label: o.label })), none()],
      selected: housemates ?? NONE,
      choose: (key) => setHousemates(key as HousematePref | null),
    },
  };
  const rows: { key: Picker; label: string; value: string | null }[] = [
    { key: 'moveIn', label: 'Move in from', value: moveIn ? formatMonth(moveIn) : null },
    { key: 'kind', label: 'Kind of place', value: KIND_OPTIONS.find((o) => o.key === kind)?.label ?? null },
    { key: 'gender', label: 'My gender', value: GENDER_OPTIONS.find((o) => o.key === gender)?.label ?? null },
    { key: 'housemates', label: 'I would live with', value: HOUSEMATE_PREF_OPTIONS.find((o) => o.key === housemates)?.label ?? null },
  ];
  const sheet = picker ? pickers[picker] : null;

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <FormHeader title="Edit profile" onCancel={() => navigation.goBack()} />

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.photo}>
          <AnimatedPressable onPress={pickAvatar} accessibilityRole="button" accessibilityLabel="Change profile photo">
            {avatarUri ? (
              <Image source={{ uri: avatarUri }} style={styles.avatar} transition={200} accessible={false} />
            ) : (
              <InitialsAvatar name={displayName} style={styles.avatar} />
            )}
            <View style={styles.avatarEditBadge}>
              <Icon name="camera" size={13} color="white" />
            </View>
          </AnimatedPressable>
          <TextButton label="Change photo" onPress={pickAvatar} style={{ alignSelf: 'center' }} accessibilityLabel="Change profile photo" />
        </View>

        <View style={styles.group}>
          <FieldLabel>Display name</FieldLabel>
          <TextInput style={[field.field, field.input]} value={displayName} onChangeText={setDisplayName} placeholder="Your name" placeholderTextColor={colors.inkSoft} accessibilityLabel="Display name" maxLength={50} />
        </View>

        <View style={styles.group}>
          <FieldLabel>Username</FieldLabel>
          <TextInput style={[field.field, field.input]} value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} placeholder="username" placeholderTextColor={colors.inkSoft} accessibilityLabel="Username" maxLength={40} />
        </View>

        <View style={styles.group}>
          <FieldLabel right={<Text style={styles.count} accessibilityLabel={`${bio.length} of ${BIO_MAX} characters`}>{bio.length} / {BIO_MAX}</Text>}>Bio</FieldLabel>
          <TextInput
            style={[field.field, field.input, styles.bioInput]}
            value={bio}
            onChangeText={setBio}
            multiline
            maxLength={BIO_MAX}
            placeholder="Tell people a bit about you"
            placeholderTextColor={colors.inkSoft}
            accessibilityLabel="Bio"
          />
        </View>

        <View style={styles.group}>
          <FieldLabel>University</FieldLabel>
          <AnimatedPressable
            style={[field.field, styles.pickerField]}
            onPress={() => setUniversityPickerVisible(true)}
            dimTo={0.55} scaleTo={1}
            accessibilityRole="button"
            accessibilityLabel={`University, ${university || 'not set'}`}
            accessibilityHint="Opens the list of universities"
          >
            <Text style={university ? styles.universityValue : styles.universityPlaceholder} numberOfLines={1}>
              {university || 'Select your university'}
            </Text>
            <Icon name="chevron-right" size={14} color={colors.fieldLine} />
          </AnimatedPressable>
        </View>
        <UniversityPickerModal
          visible={universityPickerVisible}
          selected={university || null}
          onClose={() => setUniversityPickerVisible(false)}
          onSelect={(name) => setUniversity(name ?? '')}
        />

        <Text style={styles.sectionLabel}>What I’m looking for</Text>
        <Text style={styles.sectionHint}>Optional. Saved here so your enquiries start filled in.</Text>

        <View style={styles.card}>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Monthly budget (AED)</Text>
            <TextInput
              style={styles.rowInput}
              value={budgetText}
              onChangeText={setBudgetText}
              keyboardType="number-pad"
              placeholder="Add"
              placeholderTextColor={colors.coral}
              accessibilityLabel="Monthly budget in AED"
              maxLength={9}
            />
          </View>
          {rows.map((row) => (
            <AnimatedPressable
              key={row.key}
              onPress={() => setPicker(row.key)}
              dimTo={0.55} scaleTo={1}
              accessibilityRole="button"
              accessibilityLabel={`${row.label}, ${row.value ?? 'not set'}`}
              accessibilityHint="Opens the choices"
              style={[styles.row, styles.rowDivider]}
            >
              <Text style={styles.rowLabel}>{row.label}</Text>
              <Text style={[styles.rowValue, row.value == null && styles.rowValueEmpty]} numberOfLines={1}>{row.value ?? 'Choose'}</Text>
              <Icon name="chevron-right" size={14} color={colors.fieldLine} />
            </AnimatedPressable>
          ))}
        </View>
        <Text style={styles.sectionHint}>Kind of place is kept on this phone only. Housing starts with it.</Text>
        <Text style={styles.sectionHint}>Your gender is used to match housemate preferences and, if you switch on new-place alerts, to include women-only or men-only places. It is shown on your housemate card, if you make one, and nowhere else.</Text>
      </ScrollView>

      <FormBar>
        {error ? <Notice style={{ marginBottom: 10 }}>{error}</Notice> : null}
        <PrimaryButton label="Save" onPress={save} loading={saving} />
      </FormBar>

      <ChoiceSheet
        visible={sheet != null}
        title={sheet?.title ?? ''}
        choices={sheet?.choices ?? []}
        selectedKey={sheet?.selected ?? null}
        onChoose={(key) => { haptics.tap(); sheet?.choose(key === NONE ? null : key); }}
        onClose={() => setPicker(null)}
      />
    </KeyboardAvoidingView>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.sand },
    content: { paddingHorizontal: spacing.lg, paddingBottom: 32, width: '100%', maxWidth: 680, alignSelf: 'center' },
    photo: { alignItems: 'center', gap: 2, marginTop: 8, marginBottom: 8 },
    avatar: { width: 88, height: 88, borderRadius: 44 },
    avatarEditBadge: {
      position: 'absolute', bottom: 0, right: 0, width: 28, height: 28, borderRadius: 14,
      backgroundColor: 'rgba(0,0,0,0.55)', borderWidth: 2, borderColor: colors.sand, alignItems: 'center', justifyContent: 'center',
    },
    group: { marginTop: 16 },
    count: { fontSize: 13, color: colors.inkSoft },
    bioInput: { minHeight: 96, paddingTop: 14, paddingBottom: 14, textAlignVertical: 'top' },
    pickerField: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14 },
    universityValue: { flex: 1, fontSize: 16, color: colors.ink },
    universityPlaceholder: { flex: 1, fontSize: 16, color: colors.inkSoft },
    sectionLabel: {
      fontFamily: 'HankenGrotesk_700Bold', fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.6, color: colors.inkSoft, marginTop: 28,
    },
    sectionHint: { fontSize: 13, lineHeight: 18, color: colors.inkSoft, marginTop: 6 },
    card: {
      marginTop: 12, marginBottom: 4, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line,
      borderRadius: 20, paddingHorizontal: 14,
    },
    row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
    rowDivider: { borderTopWidth: 1, borderTopColor: colors.line },
    rowLabel: { flex: 1, fontSize: 14, color: colors.inkSoft },
    rowValue: { flexShrink: 1, maxWidth: '60%', fontFamily: 'HankenGrotesk_700Bold', fontSize: 14, color: colors.ink, textAlign: 'right' },
    rowValueEmpty: { color: colors.coral },
    rowInput: {
      width: 96, minHeight: 44, fontFamily: 'HankenGrotesk_700Bold', fontSize: 14, color: colors.ink, textAlign: 'right', outlineStyle: 'none',
    } as never,
  });
}
