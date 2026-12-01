import React, { useEffect, useMemo, useState } from 'react';
import { View, StyleSheet, ScrollView, KeyboardAvoidingView, Platform } from 'react-native';
import { Text, TextInput } from '@/components/Text';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { FieldLabel, FormBar, FormHeader, formFieldStyles } from '@/components/FormParts';
import { Notice, PrimaryButton } from '@/components/housing/parts';
import { PlaceSummary } from '@/components/housing/groupParts';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/AuthContext';
import { useTheme } from '@/lib/ThemeContext';
import { createGroup, lastEnquiryPhone } from '@/lib/groupEnquiryApi';
import { groupErrorMessage, phoneProblem } from '@/lib/groupEnquiry';
import { spacing } from '@/theme/tokens';
import type { ColorTokens } from '@/theme/tokens';
import type { Residence } from '@/types';
import type { RootStackParamList } from '@/navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'StartGroup'>;

// Step one for the student who starts a group: confirm the phone number the team can reach them on.
export default function StartGroupScreen() {
  const navigation = useNavigation<Nav>();
  const { residenceId } = useRoute<Route>().params;
  const { session } = useAuth();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const field = useMemo(() => formFieldStyles(colors), [colors]);
  const myId = session?.user.id;

  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The home, only to show what the group is for (the same read the enquiry form makes).
  const [home, setHome] = useState<Residence | null>(null);
  const [homeLoading, setHomeLoading] = useState(true);

  useEffect(() => {
    if (myId) lastEnquiryPhone(myId).then((p) => setPhone((cur) => cur || p));
  }, [myId]);

  useEffect(() => {
    let live = true;
    supabase.from('residences').select('*, room_types(*)').eq('id', residenceId).maybeSingle()
      .then(({ data }) => { if (live) { setHome((data as Residence | null) ?? null); setHomeLoading(false); } });
    return () => { live = false; };
  }, [residenceId]);

  const start = async () => {
    setError(null);
    const problem = phoneProblem(phone);
    if (problem) return setError(problem);
    setBusy(true);
    try {
      const g = await createGroup(residenceId, phone);
      navigation.replace('EnquiryGroup', { groupId: g.group_id });
    } catch (e) {
      setError(groupErrorMessage(e, 'We could not start the group. Check your connection and try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <FormHeader title="Enquire with friends" onCancel={() => navigation.goBack()} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <View style={styles.column}>
          <PlaceSummary home={home} loading={homeLoading} />
          <Text style={styles.text}>
            You start a group for this home and get a 6-character code. Your friends join with it, you all see what each person would pay, and you send one enquiry to the Havenly team for the whole group.
          </Text>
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
              onSubmitEditing={start}
            />
          </View>
        </View>
      </ScrollView>
      <FormBar>
        <View style={styles.barColumn}>
          {error ? <Notice style={{ marginBottom: 10 }}>{error}</Notice> : null}
          <PrimaryButton label="Start the group" onPress={start} loading={busy} />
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
    text: { fontSize: 15, lineHeight: 22, color: colors.inkBody },
    input: { height: 52 },
  });
}
