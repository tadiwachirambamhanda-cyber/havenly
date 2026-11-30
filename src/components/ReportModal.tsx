import { SHEET_IN } from '@/theme/motion';
import React, { useMemo } from 'react';
import { Modal, Pressable, StyleSheet } from 'react-native';
import { Text } from '@/components/Text';
import Animated, { SlideInDown } from 'react-native-reanimated';
import { useTheme } from '@/lib/ThemeContext';
import { radius, spacing } from '@/theme/tokens';
import type { ColorTokens } from '@/theme/tokens';

const REASONS = ['Spam', 'Harassment or bullying', 'Inappropriate content', 'Something else'];

interface Props {
  visible: boolean;
  onClose: () => void;
  onSubmit: (reason: string) => void;
}

export default function ReportModal({ visible, onClose, onSubmit }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {/* A tap on the dim area closes; it is not a control (Cancel and Android back / Escape are). */}
      <Pressable style={styles.backdrop} onPress={onClose} accessible={false} focusable={false} importantForAccessibility="no">
        <Animated.View entering={SlideInDown.duration(SHEET_IN.duration).easing(SHEET_IN.easing)}>
          <Pressable style={styles.card} onPress={(e) => e.stopPropagation()} accessible={false} focusable={false}>
            <Text style={styles.title}>Why are you reporting this?</Text>
            {REASONS.map((reason) => (
              <Pressable key={reason} style={styles.option} onPress={() => onSubmit(reason)} accessibilityRole="button">
                <Text style={styles.optionText}>{reason}</Text>
              </Pressable>
            ))}
            <Pressable style={styles.cancel} onPress={onClose} accessibilityRole="button">
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
          </Pressable>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  card: { backgroundColor: colors.sand, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: spacing.lg, paddingBottom: 36 },
  title: { fontFamily: 'SchibstedGrotesk_600SemiBold', fontSize: 17, color: colors.ink, marginBottom: 14 },
  option: { paddingVertical: 14, borderTopWidth: 1, borderTopColor: colors.line },
  optionText: { fontSize: 14, color: colors.ink, fontWeight: '600' },
  cancel: { paddingVertical: 14, marginTop: 8, alignItems: 'center' },
  cancelText: { fontSize: 14, color: colors.inkSoft, fontWeight: '700' },
  });
}
