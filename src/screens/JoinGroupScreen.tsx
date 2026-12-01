import React, { useEffect, useMemo, useState } from 'react';
import { View, StyleSheet, ScrollView, KeyboardAvoidingView, Platform } from 'react-native';
import { Text, TextInput } from '@/components/Text';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { FieldLabel, FormBar, FormHeader, formFieldStyles } from '@/components/FormParts';
import { Notice, PrimaryButton, TextButton } from '@/components/housing/parts';
import { PlaceSummary, ShareLine } from '@/components/housing/groupParts';
import { billsInputOf, priceInfo } from '@/components/housing/listingModel';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/AuthContext';
import { useTheme } from '@/lib/ThemeContext';
import { haptics } from '@/lib/haptics';
import { joinGroup, lastEnquiryPhone, previewGroup, type GroupPreview } from '@/lib/groupEnquiryApi';
import { GROUP_MAX, cleanCode, codeProblem, eachPersonLine, groupErrorMessage, phoneProblem } from '@/lib/groupEnquiry';
import { splitRent } from '@/lib/rentSplit';
import { spacing } from '@/theme/tokens';
import type { ColorTokens } from '@/theme/tokens';
import type { Residence } from '@/types';
import type { RootStackParamList } from '@/navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;

// A friend joins a group: type the code, see the home and who started it, add a phone number, join.
export default function JoinGroupScreen() {
  const navigation = useNavigation<Nav>();
  const { session } = useAuth();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const field = useMemo(() => formFieldStyles(colors), [colors]);
  const myId = session?.user.id;

  const [code, setCode] = useState('');
  const [phone, setPhone] = useState('');
  const [preview, setPreview] = useState<GroupPreview | null>(null);
  const [home, setHome] = useState<Residence | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (myId) lastEnquiryPhone(myId).then((p) => setPhone((cur) => cur || p));
  }, [myId]);

  const find = async () => {
    setError(null);
    setPreview(null);
    setHome(null);
    const problem = codeProblem(code);
    if (problem) return setError(problem);
    setBusy(true);
    try {
      const p = await previewGroup(cleanCode(code));
      if (!p) { setError('That code does not match a group. Check it with your friend.'); return; }
      if (p.status !== 'open') { setError('This group is no longer open.'); return; }
      const { data } = await supabase.from('residences').select('*, room_types(*)').eq('id', p.residence_id).maybeSingle();
      setHome((data as Residence | null) ?? null);
      setPreview(p);
    } catch (e) {
      setError(groupErrorMessage(e, 'We could not look that code up. Check your connection and try again.'));
    } finally {
      setBusy(false);
    }
  };

  const join = async () => {
    setError(null);
    const problem = phoneProblem(phone);
    if (problem) return setError(problem);
    setBusy(true);
    try {
      const groupId = await joinGroup(cleanCode(code), phone);
      haptics.success();
      navigation.replace('EnquiryGroup', { groupId });
    } catch (e) {
      setError(groupErrorMessage(e, 'We could not add you to the group. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const rent = home ? priceInfo(home).now : null;
  const peopleAfter = preview ? preview.members + 1 : 0;
  const split = home && rent != null && peopleAfter >= 1 && peopleAfter <= 10
    ? splitRent({ rentAed: rent, depositAed: home.deposit_aed, feesAed: home.move_in_fee_aed, bills: billsInputOf(home), people: peopleAfter })
    : null;

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <FormHeader title="Join with a code" onCancel={() => navigation.goBack()} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <View style={styles.column}>
          <View>
            <FieldLabel>Group code</FieldLabel>
            <TextInput
              style={[field.field, field.input, styles.codeField, preview ? styles.codeFieldDone : null]}
              value={code}
              onChangeText={(t) => { setCode(cleanCode(t).slice(0, 6)); setPreview(null); setHome(null); }}
              autoCapitalize="characters"
              autoCorrect={false}
              placeholder="ABC234"
              placeholderTextColor={colors.inkSoft}
              maxLength={7}
              accessibilityLabel="Group code"
              onSubmitEditing={find}
              editable={!preview}
            />
            {!preview ? <Text style={styles.hint}>Six letters and numbers, from the friend who started the group.</Text> : null}
          </View>

          {preview ? (
            <>
              <View style={styles.card}>
                <PlaceSummary home={home} name={preview.residence_name} />
                <Text style={styles.meta}>Started by {preview.organiser_name}, {preview.members === 1 ? '1 person' : `${preview.members} people`} so far (up to {GROUP_MAX}).</Text>
                <ShareLine text={`${eachPersonLine(split, peopleAfter)} with you`} mint={!!split} />
              </View>
              <Notice kind="note">The team sees every member’s name, university and phone number. Other students only see names.</Notice>
              <View>
                <FieldLabel>Your phone or WhatsApp number</FieldLabel>
                <TextInput
                  style={[field.field, field.input, styles.input]}
                  value={phone}
                  onChangeText={setPhone}
                  keyboardType="phone-pad"
                  autoComplete="tel"
                  placeholder="+971 50 123 4567"
                  placeholderTextColor={colors.inkSoft}
                  maxLength={20}
                  accessibilityLabel="Your phone or WhatsApp number"
                />
              </View>
              <TextButton label="Use a different code" onPress={() => { setPreview(null); setHome(null); setCode(''); }} style={{ alignSelf: 'center' }} />
            </>
          ) : null}
        </View>
      </ScrollView>
      <FormBar>
        <View style={styles.barColumn}>
          {error ? <Notice style={{ marginBottom: 10 }}>{error}</Notice> : null}
          {preview
            ? <PrimaryButton label="Join the group" onPress={join} loading={busy} />
            : <PrimaryButton label="Find the group" onPress={find} loading={busy} />}
        </View>
      </FormBar>
    </KeyboardAvoidingView>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.sand },
    body: { paddingHorizontal: spacing.lg, paddingTop: 8, paddingBottom: 24 },
    column: { width: '100%', maxWidth: 640, alignSelf: 'center', gap: 16 },
    barColumn: { width: '100%', maxWidth: 640, alignSelf: 'center' },
    input: { height: 52 },
    codeField: { height: 60, fontFamily: 'SchibstedGrotesk_800ExtraBold', fontSize: 26, letterSpacing: 6, textAlign: 'center' },
    codeFieldDone: { borderColor: colors.line, color: colors.inkSoft },
    hint: { fontSize: 13, lineHeight: 18, color: colors.inkSoft, marginTop: 6 },
    card: { backgroundColor: colors.white, borderRadius: 22, borderWidth: 1, borderColor: colors.line, padding: 16, gap: 12 },
    meta: { fontSize: 14, lineHeight: 20, color: colors.inkSoft },
  });
}
