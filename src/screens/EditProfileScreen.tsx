import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, StyleSheet, ScrollView, type ScrollViewInstance, ActivityIndicator, KeyboardAvoidingView, Platform } from 'react-native';
import { Text, TextInput } from '@/components/Text';
import AnimatedPressable from '@/components/AnimatedPressable';
import { useNavigation } from '@react-navigation/native';
import ScreenHeader from '@/components/ScreenHeader';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import InitialsAvatar from '@/components/InitialsAvatar';
import Icon from '@/components/Icon';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/AuthContext';
import { useTheme } from '@/lib/ThemeContext';
import { useToast } from '@/lib/ToastContext';
import { haptics } from '@/lib/haptics';
import { useConfirmDiscard } from '@/lib/useConfirmDiscard';
import { radius, spacing } from '@/theme/tokens';
import type { ColorTokens } from '@/theme/tokens';
import UniversityPickerModal from '@/components/UniversityPickerModal';
import { Notice, PrimaryButton } from '@/components/housing/parts';
import { upcomingMonths, formatMonth } from '@/lib/housing';
import { saveOwnRow } from '@/lib/ownRow';
import { HOUSEMATE_PREF_OPTIONS, parseBudget, type HousematePref } from '@/lib/profilePrefs';
import { KIND_OPTIONS, type KindChoice } from '@/lib/firstOpen';
import { saveAccountKind, useAccountKind } from '@/lib/firstOpenStore';

export default function EditProfileScreen() {
  const navigation = useNavigation();
  const { session, profile, refreshProfile, isGuest } = useAuth();
  const { colors } = useTheme();
  const { showToast } = useToast();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [username, setUsername] = useState(profile?.username ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [university, setUniversity] = useState(profile?.university ?? '');
  const [avatarUri, setAvatarUri] = useState<string | null>(profile?.avatar_url ?? null);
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
  const scrollRef = useRef<ScrollViewInstance>(null);
  // The error is shown at the top of the form; bring it into view (Save can be tapped from the bottom).
  useEffect(() => { if (error) scrollRef.current?.scrollTo({ y: 0, animated: true }); }, [error]);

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
        const ext = avatarUri.split('.').pop()?.toLowerCase() ?? 'jpg';
        const path = `${session.user.id}/${Date.now()}.${ext}`;
        const arrayBuffer = await fetch(avatarUri).then((r) => r.arrayBuffer());
        const { error: uploadError } = await supabase.storage.from('avatars').upload(path, arrayBuffer, {
          contentType: `image/${ext === 'jpg' ? 'jpeg' : ext}`,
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

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView ref={scrollRef} style={styles.container} contentContainerStyle={{ paddingBottom: 60 }}>
      <ScreenHeader
        title="Edit profile"
        right={(
          <AnimatedPressable style={styles.saveTop} onPress={save} disabled={saving} accessibilityRole="button" accessibilityState={{ disabled: saving, busy: saving }} accessibilityLabel="Save profile">
            {saving ? <ActivityIndicator color={colors.coral} /> : <Text style={styles.saveBtn}>Save</Text>}
          </AnimatedPressable>
        )}
      />

      {error ? <Notice style={{ marginHorizontal: spacing.lg, marginBottom: 8 }}>{error}</Notice> : null}

      <AnimatedPressable style={styles.avatarWrap} onPress={pickAvatar} accessibilityRole="button" accessibilityLabel="Change profile photo">
        {avatarUri ? (
          <Image source={{ uri: avatarUri }} style={styles.avatar} transition={200} />
        ) : (
          <InitialsAvatar name={displayName} style={styles.avatar} />
        )}
        <View style={styles.avatarEditBadge}>
          <Icon name="camera" size={11} color="white" />
        </View>
      </AnimatedPressable>

      <Text style={styles.label}>Display name</Text>
      <TextInput style={styles.input} value={displayName} onChangeText={setDisplayName} placeholder="Your name" placeholderTextColor={colors.inkSoft} />

      <Text style={styles.label}>Username</Text>
      <TextInput style={styles.input} value={username} onChangeText={setUsername} autoCapitalize="none" placeholder="username" placeholderTextColor={colors.inkSoft} />

      <Text style={styles.label}>Bio</Text>
      <TextInput style={[styles.input, styles.bioInput]} value={bio} onChangeText={setBio} multiline placeholder="Tell people a bit about you" placeholderTextColor={colors.inkSoft} />

      <Text style={styles.label}>University</Text>
      <AnimatedPressable style={styles.input} onPress={() => setUniversityPickerVisible(true)} accessibilityRole="button" accessibilityLabel={`University, ${university || 'not set'}`} accessibilityHint="Opens the list of universities">
        <Text style={university ? styles.universityValue : styles.universityPlaceholder}>
          {university || 'Select your university'}
        </Text>
      </AnimatedPressable>
      <UniversityPickerModal
        visible={universityPickerVisible}
        selected={university || null}
        onClose={() => setUniversityPickerVisible(false)}
        onSelect={(name) => setUniversity(name ?? '')}
      />

      <Text style={styles.section}>What I’m looking for</Text>
      <Text style={styles.sectionHint}>Optional. Saved here so your enquiries start filled in.</Text>

      <Text style={styles.label}>Monthly budget (AED)</Text>
      <TextInput
        style={styles.input}
        value={budgetText}
        onChangeText={setBudgetText}
        keyboardType="number-pad"
        placeholder="For example 3000"
        placeholderTextColor={colors.inkSoft}
        accessibilityLabel="Monthly budget in AED"
        maxLength={9}
      />

      <Text style={styles.label}>Move in from</Text>
      <View style={styles.chipGrid}>
        {months.map((m) => {
          const on = moveIn === m;
          return (
            <AnimatedPressable key={m} style={[styles.chip, on && styles.chipOn]} onPress={() => { haptics.tap(); setMoveIn(on ? null : m); }} accessibilityRole="button" accessibilityState={{ selected: on }}>
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{formatMonth(m)}</Text>
            </AnimatedPressable>
          );
        })}
      </View>

      <Text style={styles.label}>Kind of place</Text>
      <View style={styles.chipGrid}>
        {KIND_OPTIONS.map((o) => {
          const on = kind === o.key;
          return (
            <AnimatedPressable key={o.key} style={[styles.chip, on && styles.chipOn]} onPress={() => { haptics.tap(); setKindPick(on ? null : o.key); }} accessibilityRole="button" accessibilityState={{ selected: on }}>
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{o.label}</Text>
            </AnimatedPressable>
          );
        })}
      </View>
      <Text style={styles.sectionHint}>Kept on this phone only. Housing starts with it.</Text>

      <Text style={styles.label}>My gender (optional)</Text>
      <View style={styles.chipGrid}>
        {([{ key: 'female', label: 'Woman' }, { key: 'male', label: 'Man' }] as const).map((o) => {
          const on = gender === o.key;
          return (
            <AnimatedPressable key={o.key} style={[styles.chip, on && styles.chipOn]} onPress={() => { haptics.tap(); setGender(on ? null : o.key); }} accessibilityRole="button" accessibilityState={{ selected: on }}>
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{o.label}</Text>
            </AnimatedPressable>
          );
        })}
      </View>
      <Text style={styles.sectionHint}>Used to match housemate preferences and, if you switch on new-place alerts, to include women-only or men-only places. It is shown on your housemate card, if you make one, and nowhere else.</Text>

      <Text style={styles.label}>I would live with</Text>
      <View style={styles.chipGrid}>
        {HOUSEMATE_PREF_OPTIONS.map((o) => {
          const on = housemates === o.key;
          return (
            <AnimatedPressable key={o.key} style={[styles.chip, on && styles.chipOn]} onPress={() => { haptics.tap(); setHousemates(on ? null : o.key); }} accessibilityRole="button" accessibilityState={{ selected: on }}>
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{o.label}</Text>
            </AnimatedPressable>
          );
        })}
      </View>

      <View style={{ paddingHorizontal: spacing.lg, marginTop: 28 }}>
        <PrimaryButton label="Save" onPress={save} loading={saving} />
      </View>
    </ScrollView>
    </KeyboardAvoidingView>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.sand },
  saveTop: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  saveBtn: { fontFamily: 'HankenGrotesk_700Bold', fontSize: 16, color: colors.coral },
  avatarWrap: { alignSelf: 'flex-start', marginTop: 8, marginLeft: spacing.lg, marginBottom: 20 },
  avatar: { width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: colors.sand },
  avatarEditBadge: {
    position: 'absolute', bottom: 0, right: 0, width: 24, height: 24, borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.55)', borderWidth: 2, borderColor: colors.sand, alignItems: 'center', justifyContent: 'center',
  },
  label: {
    fontFamily: 'HankenGrotesk_700Bold', fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.6, color: colors.inkSoft, paddingHorizontal: spacing.lg, marginTop: 16, marginBottom: 6,
  },
  input: {
    marginHorizontal: spacing.lg, minHeight: 54, justifyContent: 'center', backgroundColor: colors.white, borderWidth: 1, borderColor: colors.fieldLine,
    borderRadius: 16, paddingHorizontal: 14, paddingVertical: 14, fontSize: 16, color: colors.ink,
  },
  bioInput: { minHeight: 96, textAlignVertical: 'top' },
  universityValue: { fontSize: 16, color: colors.ink },
  universityPlaceholder: { fontSize: 16, color: colors.inkSoft },
  section: { fontFamily: 'SchibstedGrotesk_800ExtraBold', fontSize: 19, letterSpacing: -0.4, color: colors.ink, paddingHorizontal: spacing.lg, marginTop: 28 },
  sectionHint: { fontSize: 13, color: colors.inkSoft, paddingHorizontal: spacing.lg, marginTop: 4 },
  chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: spacing.lg },
  chip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.fieldLine, backgroundColor: colors.white },
  chipOn: { backgroundColor: colors.coralFill, borderColor: colors.coralFill },
  chipText: { fontFamily: 'HankenGrotesk_700Bold', fontSize: 14, color: colors.ink },
  chipTextOn: { color: '#FFFFFF' },
  });
}
