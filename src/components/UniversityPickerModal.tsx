import React, { useMemo } from 'react';
import { Modal, View, Pressable, StyleSheet, ScrollView } from 'react-native';
import { Text } from '@/components/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '@/components/Icon';
import { useTheme } from '@/lib/ThemeContext';
import { spacing } from '@/theme/tokens';
import type { ColorTokens } from '@/theme/tokens';
import { UNIVERSITIES } from '@/constants/universities';

interface Props {
  visible: boolean;
  selected: string | null;
  onClose: () => void;
  onSelect: (name: string | null) => void;
}

export default function UniversityPickerModal({ visible, selected, onClose, onSelect }: Props) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const emirates = Array.from(new Set(UNIVERSITIES.map((u) => u.emirate)));

  const pick = (name: string | null) => {
    onSelect(name);
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { paddingTop: insets.top + 12 }]}>
        <View style={styles.header}>
          <Pressable onPress={onClose} accessibilityRole="button" hitSlop={12} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={styles.headerBtn}>Cancel</Text></Pressable>
          <Text style={styles.headerTitle}>Your university</Text>
          <View style={{ width: 50 }} />
        </View>
        <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
          <Pressable style={styles.row} onPress={() => pick(null)} accessibilityRole="radio" accessibilityState={{ checked: !selected }}>
            <Text style={styles.rowText}>Not listed / prefer not to say</Text>
            {!selected && <Icon name="check" size={17} color={colors.coral} />}
          </Pressable>
          {emirates.map((emirate) => (
            <View key={emirate}>
              <Text style={styles.groupLabel}>{emirate}</Text>
              {UNIVERSITIES.filter((u) => u.emirate === emirate).map((u) => (
                <Pressable key={u.name} style={styles.row} onPress={() => pick(u.name)} accessibilityRole="radio" accessibilityState={{ checked: selected === u.name }}>
                  <Text style={styles.rowText}>{u.name}</Text>
                  {selected === u.name && <Icon name="check" size={17} color={colors.coral} />}
                </Pressable>
              ))}
            </View>
          ))}
        </ScrollView>
      </View>
    </Modal>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.sand },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  headerTitle: { fontFamily: 'SchibstedGrotesk_600SemiBold', fontSize: 17, color: colors.ink },
  headerBtn: { fontSize: 14, fontWeight: '600', color: colors.inkSoft, width: 50 },
  groupLabel: {
    fontFamily: 'HankenGrotesk_700Bold', fontSize: 12, lineHeight: 16, textTransform: 'uppercase', letterSpacing: 0.6, color: colors.inkSoft, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: 8,
  },
  row: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing.lg, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: colors.line,
  },
  rowText: { fontSize: 14, color: colors.ink, flex: 1, paddingRight: 12 },
  });
}
