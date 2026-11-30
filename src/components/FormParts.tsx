import React, { forwardRef, useMemo, useState } from 'react';
import { View, StyleSheet, type StyleProp, type ViewStyle, type TextInputInstance, type TextInputProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, TextInput } from '@/components/Text';
import AnimatedPressable from '@/components/AnimatedPressable';
import { useTheme } from '@/lib/ThemeContext';
import { spacing } from '@/theme/tokens';
import type { ColorTokens } from '@/theme/tokens';

// Pieces the account forms share (Edit profile, Change password), in the look of the enquiry form and the
// sign-in sheet (design/handoff/README.md, "Enquiry" and "Welcome and sign in", 2026-11-30 / 12-01).

// Cancel as berry text, the title in the middle, a spacer as wide as Cancel so the title stays centred.
export function FormHeader({ title, onCancel }: { title: string; onCancel: () => void }) {
  const { colors } = useTheme();
  const s = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.header, { paddingTop: insets.top + 12 }]}>
      <AnimatedPressable onPress={onCancel} dimTo={0.55} style={s.headerSide} accessibilityRole="button" accessibilityLabel="Cancel">
        <Text style={s.headerBtn}>Cancel</Text>
      </AnimatedPressable>
      <Text style={s.headerTitle} numberOfLines={1} accessibilityRole="header">{title}</Text>
      <View style={s.headerSide} />
    </View>
  );
}

// A visible label above a field.
export function FieldLabel({ children, right }: { children: string; right?: React.ReactNode }) {
  const { colors } = useTheme();
  const s = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={s.labelRow}>
      <Text style={s.label}>{children}</Text>
      {right}
    </View>
  );
}

// The white bar fixed under the form: any error, then the main button.
export function FormBar({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  const s = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  return <View style={[s.bar, { paddingBottom: insets.bottom + 12 }]}>{children}</View>;
}

// A password field with Show / Hide inside it (44 px target), like the sign-in sheet.
export const PasswordField = forwardRef<TextInputInstance, Omit<TextInputProps, 'secureTextEntry' | 'style'> & {
  accessibilityLabel: string; style?: StyleProp<ViewStyle>;
  // How Show / Hide names this field to a screen reader ("new password" gives "Show new password").
  toggleName?: string;
}>(function PasswordField({ accessibilityLabel, style, toggleName, ...input }, ref) {
  const { colors } = useTheme();
  const s = useMemo(() => createStyles(colors), [colors]);
  const [show, setShow] = useState(false);
  return (
    <View style={[s.field, s.passwordField, style]}>
      <TextInput
        ref={ref}
        {...input}
        style={[s.input, s.passwordInput]}
        placeholderTextColor={colors.inkSoft}
        secureTextEntry={!show}
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel={accessibilityLabel}
      />
      <AnimatedPressable
        onPress={() => setShow((v) => !v)}
        dimTo={0.55}
        accessibilityRole="button"
        accessibilityLabel={`${show ? 'Hide' : 'Show'} ${toggleName ?? accessibilityLabel.toLowerCase()}`}
        style={s.showBtn}
      >
        <Text style={s.showText}>{show ? 'Hide' : 'Show'}</Text>
      </AnimatedPressable>
    </View>
  );
});

export function formFieldStyles(colors: ColorTokens) {
  const s = createStyles(colors);
  return { field: s.field, input: s.input };
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    header: {
      flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8,
      paddingHorizontal: spacing.lg, paddingBottom: 6,
    },
    headerSide: { width: 64, minHeight: 44, justifyContent: 'center' },
    headerBtn: { fontFamily: 'HankenGrotesk_700Bold', fontSize: 15, color: colors.coral },
    headerTitle: { flex: 1, textAlign: 'center', fontFamily: 'HankenGrotesk_700Bold', fontSize: 16, color: colors.ink },
    labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 },
    label: { fontFamily: 'HankenGrotesk_700Bold', fontSize: 13, color: colors.ink },
    bar: { backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.line, paddingHorizontal: 16, paddingTop: 12 },
    field: { minHeight: 52, borderRadius: 16, borderWidth: 1.5, borderColor: colors.fieldLine, backgroundColor: colors.white },
    input: { paddingHorizontal: 14, fontSize: 16, color: colors.ink, outlineStyle: 'none' } as never,
    passwordField: { flexDirection: 'row', alignItems: 'center' },
    passwordInput: { flex: 1, height: 52 },
    showBtn: { minHeight: 44, minWidth: 56, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
    showText: { fontFamily: 'HankenGrotesk_700Bold', fontSize: 14, color: colors.ink },
  });
}
