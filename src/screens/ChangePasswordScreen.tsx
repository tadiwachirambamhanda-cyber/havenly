import React, { useMemo, useState } from 'react';
import { View, StyleSheet, ScrollView, KeyboardAvoidingView, Platform } from 'react-native';
import { Text } from '@/components/Text';
import { useNavigation } from '@react-navigation/native';
import { FieldLabel, FormBar, FormHeader, PasswordField } from '@/components/FormParts';
import { Notice, PrimaryButton } from '@/components/housing/parts';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/AuthContext';
import { useTheme } from '@/lib/ThemeContext';
import { useToast } from '@/lib/ToastContext';
import { haptics } from '@/lib/haptics';
import { PASSWORD_HINT, passwordProblem } from '@/lib/passwordRules';
import { spacing } from '@/theme/tokens';
import type { ColorTokens } from '@/theme/tokens';

// The rule in words, under the field (the same line the sign-in sheet shows when creating an account).
const RULE_LINE = 'At least 8 characters, with a capital letter, a small letter and a number.';

export default function ChangePasswordScreen() {
  const navigation = useNavigation();
  const { isGuest } = useAuth();
  const { colors } = useTheme();
  const { showToast } = useToast();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setError(null);
    // Demo mode never changes a password (the button is off; this also covers Done on the keyboard).
    if (isGuest) return;
    const problem = passwordProblem(password);
    if (problem) return setError(problem);
    if (password !== confirm) return setError('The two passwords do not match.');
    setSaving(true);
    let updateError: { message?: string } | null = null;
    try {
      ({ error: updateError } = await supabase.auth.updateUser({ password }));
    } catch (e) {
      updateError = { message: e instanceof Error ? e.message : '' };
    } finally {
      setSaving(false);
    }
    if (updateError) {
      const msg = updateError.message ?? '';
      if (/same|different/i.test(msg)) return setError('Choose a password you have not used for this account before.');
      if (/reauth|recent|session/i.test(msg)) return setError('For your safety, log out and log back in, then change your password.');
      return setError('We could not change your password. Check your connection and try again.');
    }
    haptics.success();
    showToast('Password changed');
    navigation.goBack();
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <FormHeader title="Change password" onCancel={() => navigation.goBack()} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {isGuest ? <Notice kind="note">Demo mode shows this screen only. Make an account to change a password.</Notice> : null}

        <View>
          <FieldLabel>New password</FieldLabel>
          <PasswordField
            placeholder={PASSWORD_HINT}
            textContentType="newPassword"
            autoComplete="new-password"
            value={password}
            onChangeText={setPassword}
            accessibilityLabel="New password"
            maxLength={72}
          />
          <Text style={styles.rule}>{RULE_LINE}</Text>
        </View>

        <View>
          <FieldLabel>Repeat the new password</FieldLabel>
          <PasswordField
            placeholder="Type it again"
            textContentType="newPassword"
            autoComplete="new-password"
            value={confirm}
            onChangeText={setConfirm}
            onSubmitEditing={save}
            returnKeyType="done"
            accessibilityLabel="Repeat the new password"
            toggleName="repeated password"
            maxLength={72}
          />
        </View>
      </ScrollView>

      <FormBar>
        {error ? <Notice style={{ marginBottom: 10 }}>{error}</Notice> : null}
        <PrimaryButton label="Change password" onPress={save} loading={saving} disabled={isGuest || !password || !confirm} />
      </FormBar>
    </KeyboardAvoidingView>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.sand },
    content: { paddingHorizontal: spacing.lg, paddingTop: 8, paddingBottom: 32, gap: 18, width: '100%', maxWidth: 680, alignSelf: 'center' },
    rule: { fontSize: 13, lineHeight: 18, color: colors.inkMuted, marginTop: 6 },
  });
}
