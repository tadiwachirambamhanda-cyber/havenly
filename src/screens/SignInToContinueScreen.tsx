import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, StyleSheet, ScrollView, KeyboardAvoidingView, Platform, type TextInputInstance } from 'react-native';
import { Text, TextInput } from '@/components/Text';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AnimatedPressable from '@/components/AnimatedPressable';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/AuthContext';
import { useTheme } from '@/lib/ThemeContext';
import { PASSWORD_HINT, passwordProblem } from '@/lib/passwordRules';
import { FilterRow, FilterTab, Notice, PrimaryButton, SheetHeader, TextButton } from '@/components/housing/parts';
import { SIGN_IN_LINE, signInTitle } from '@/components/welcomeCopy';
import { clearPendingReturn, setPendingReturn } from '@/components/housing/pendingReturn';
import type { ColorTokens } from '@/theme/tokens';
import type { RootStackParamList } from '@/navigation/RootNavigator';

type Route = RouteProp<RootStackParamList, 'SignInToContinue'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;

// The title says why the sheet opened (save, enquire, housemates, community); Sign in and Create account sit
// side by side as an underlined pair (design/handoff/WelcomePremium.dc.html, Option 1).
export default function SignInToContinueScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { reason, residenceId } = route.params;
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [mode, setMode] = useState<'create' | 'login'>(reason === 'login' ? 'login' : 'create');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const passwordRef = useRef<TextInputInstance>(null);
  const { enterGuest } = useAuth();

  // Once there is an account, the visitor lands back on this listing (see HousingScreen).
  useEffect(() => {
    if (residenceId) setPendingReturn(residenceId);
  }, [residenceId]);

  const close = () => {
    clearPendingReturn();
    navigation.goBack();
  };

  const submit = async () => {
    setError(null);
    setInfo(null);
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setError('Enter your email and a password.');
      return;
    }
    if (mode === 'create') {
      const problem = passwordProblem(password);
      if (problem) {
        setError('Use at least 8 characters, with a capital letter, a small letter and a number.');
        return;
      }
    }
    setBusy(true);
    try {
      if (mode === 'create') {
        const { data, error: signUpError } = await supabase.auth.signUp({ email: cleanEmail, password });
        if (signUpError) { setError(signUpError.message); return; }
        if (!data.session) setInfo('Account created. Check your inbox to confirm your email, then log in.');
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
        if (signInError) setError('That email and password do not match. Check them and try again.');
      }
      // On success the app picks up the new session and moves on by itself.
    } catch {
      setError('We could not reach Havenly. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const switchTo = (next: 'create' | 'login') => {
    setError(null);
    setInfo(null);
    setMode(next);
  };

  return (
    <View style={styles.container}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.sheet}>
        <SheetHeader title={signInTitle(reason)} onClose={close} />
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: insets.bottom + 20, gap: 14 }} keyboardShouldPersistTaps="handled">
          <Text style={styles.body}>{SIGN_IN_LINE}</Text>

          <FilterRow scroll={false} style={styles.tabs}>
            <FilterTab label="Sign in" selected={mode === 'login'} onPress={() => switchTo('login')} />
            <FilterTab label="Create account" selected={mode === 'create'} onPress={() => switchTo('create')} />
          </FilterRow>

          <View>
            <Text style={styles.label}>Email</Text>
            <TextInput
              style={[styles.field, styles.input]}
              placeholder="you@example.com"
              placeholderTextColor={colors.inkSoft}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              textContentType="emailAddress"
              autoComplete="email"
              value={email}
              onChangeText={setEmail}
              returnKeyType="next"
              onSubmitEditing={() => passwordRef.current?.focus()}
              accessibilityLabel="Email"
              maxLength={254}
            />
          </View>

          <View>
            <Text style={styles.label}>Password</Text>
            <View style={[styles.field, styles.passwordField, error ? styles.fieldBad : null]}>
              <TextInput
                ref={passwordRef}
                style={[styles.input, styles.passwordInput]}
                placeholder={mode === 'create' ? PASSWORD_HINT : 'Your password'}
                placeholderTextColor={colors.inkSoft}
                secureTextEntry={!showPassword}
                textContentType={mode === 'create' ? 'newPassword' : 'password'}
                autoComplete={mode === 'create' ? 'new-password' : 'current-password'}
                value={password}
                onChangeText={setPassword}
                returnKeyType="go"
                onSubmitEditing={submit}
                accessibilityLabel="Password"
                maxLength={72}
              />
              <AnimatedPressable
                onPress={() => setShowPassword((v) => !v)}
                dimTo={0.55}
                accessibilityRole="button"
                accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                style={styles.showBtn}
              >
                <Text style={styles.showText}>{showPassword ? 'Hide' : 'Show'}</Text>
              </AnimatedPressable>
            </View>
            {mode === 'create' ? <Text style={styles.rule}>At least 8 characters, with a capital letter, a small letter and a number.</Text> : null}
          </View>

          {error ? <Notice>{error}</Notice> : null}
          {info ? <Notice kind="note">{info}</Notice> : null}
          {busy ? <Notice kind="note">{mode === 'create' ? 'Creating your account...' : 'Signing you in...'}{residenceId ? ' You will go straight back to the listing you were on.' : ''}</Notice> : null}

          <PrimaryButton label={mode === 'create' ? 'Create account' : 'Sign in'} onPress={submit} loading={busy} />
          <View style={styles.links}>
            <TextButton label="Not now" onPress={close} />
            {reason === 'join' || reason === 'login' ? (
              <TextButton
                label="Just looking? Explore the demo"
                onPress={enterGuest}
                accessibilityLabel="Explore Havenly without signing up, a read-only demo with sample content"
              />
            ) : null}
          </View>

          <Text style={styles.legal}>
            By creating an account you agree to the{' '}
            <Text style={styles.legalLink} onPress={() => navigation.navigate('Legal', { doc: 'terms' })} accessibilityRole="link">Terms of use</Text>
            {' '}and the{' '}
            <Text style={styles.legalLink} onPress={() => navigation.navigate('Legal', { doc: 'privacy' })} accessibilityRole="link">Privacy policy</Text>.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: 'rgba(20,16,18,0.55)', justifyContent: 'flex-end' },
    sheet: { backgroundColor: colors.sand, borderTopLeftRadius: 22, borderTopRightRadius: 22, maxHeight: '96%', width: '100%' },
    body: { fontSize: 15, lineHeight: 21, color: colors.inkSoft },
    // The pair's hairline runs the full width of the sheet.
    tabs: { marginHorizontal: -16 },
    label: { fontFamily: 'HankenGrotesk_700Bold', fontSize: 13, color: colors.ink, marginBottom: 6 },
    field: { height: 52, borderRadius: 16, borderWidth: 1.5, borderColor: colors.fieldLine, backgroundColor: colors.white },
    input: { paddingHorizontal: 14, fontSize: 16, color: colors.ink, outlineStyle: 'none' } as never,
    passwordField: { flexDirection: 'row', alignItems: 'center' },
    passwordInput: { flex: 1, height: '100%' },
    showBtn: { minHeight: 44, minWidth: 56, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
    showText: { fontFamily: 'HankenGrotesk_700Bold', fontSize: 14, color: colors.ink },
    fieldBad: { borderColor: colors.errorText, borderWidth: 2 },
    rule: { fontSize: 13, color: colors.inkMuted, marginTop: 6 },
    links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 16 },
    legal: { fontSize: 12, lineHeight: 17, color: colors.inkMuted, textAlign: 'center' },
    legalLink: { textDecorationLine: 'underline', color: colors.ink },
  });
}
