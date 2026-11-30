import React, { useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import { Text, TextInput } from '@/components/Text';
import Icon from '@/components/Icon';
import AnimatedPressable from '@/components/AnimatedPressable';
import { FieldLabel, formFieldStyles } from '@/components/FormParts';
import { useTheme } from '@/lib/ThemeContext';
import type { ColorTokens } from '@/theme/tokens';
import { BOLD } from './ui';

// The team forms (Manage events, Manage perks) in the look of Edit profile and the enquiry form:
// a visible label above a white field, and a white card of 52 px choice rows.

export function LabelledField({
  label, value, onChangeText, placeholder, multiline, maxLength, keyboardType, autoCapitalize,
}: {
  label: string; value: string; onChangeText: (t: string) => void; placeholder?: string; multiline?: boolean; maxLength?: number;
  keyboardType?: 'default' | 'numbers-and-punctuation'; autoCapitalize?: 'none' | 'sentences';
}) {
  const { colors } = useTheme();
  const f = useMemo(() => formFieldStyles(colors), [colors]);
  return (
    <View>
      <FieldLabel>{label}</FieldLabel>
      <View style={f.field}>
        <TextInput
          value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={colors.inkSoft}
          multiline={multiline} maxLength={maxLength} keyboardType={keyboardType} autoCapitalize={autoCapitalize}
          accessibilityLabel={label}
          style={[f.input, multiline ? { minHeight: 96, paddingVertical: 12, textAlignVertical: 'top' } : { height: 52 }]}
        />
      </View>
    </View>
  );
}

export function ChoiceRows({ rows }: { rows: { key: string; label: string; value: string | null; onPress: () => void }[] }) {
  const { colors } = useTheme();
  const s = useMemo(() => styles(colors), [colors]);
  return (
    <View style={s.card}>
      {rows.map((r, i) => (
        <AnimatedPressable
          key={r.key} onPress={r.onPress} dimTo={0.55} scaleTo={1} style={[s.row, i > 0 && s.divider]}
          accessibilityRole="button" accessibilityLabel={`${r.label}, ${r.value ?? 'not chosen yet'}`} accessibilityHint="Opens the choices"
        >
          <Text style={s.label}>{r.label}</Text>
          <Text style={[s.value, r.value == null && s.empty]} numberOfLines={1}>{r.value ?? 'Choose'}</Text>
          <Icon name="chevron-right" size={14} color={colors.fieldLine} />
        </AnimatedPressable>
      ))}
    </View>
  );
}

function styles(colors: ColorTokens) {
  return StyleSheet.create({
    card: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, borderRadius: 20, paddingHorizontal: 14 },
    row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
    divider: { borderTopWidth: 1, borderTopColor: colors.line },
    label: { flex: 1, fontSize: 14, color: colors.inkSoft },
    value: { flexShrink: 1, maxWidth: '60%', fontFamily: BOLD, fontSize: 14, color: colors.ink, textAlign: 'right' },
    empty: { color: colors.coral },
  });
}
