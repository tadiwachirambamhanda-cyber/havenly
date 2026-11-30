import React from 'react';
import { View } from 'react-native';
import { Text } from '@/components/Text';
import Icon from '@/components/Icon';
import AnimatedPressable from '@/components/AnimatedPressable';
import { useTheme } from '@/lib/ThemeContext';
import { BottomSheet } from './parts';

export interface Choice {
  key: string;
  label: string;
}

// A small bottom sheet listing the choices for one row of a form, with a check on the chosen one.
// Choosing closes it; the X, a tap on the dim area and Escape / Android back close it without a change.
export default function ChoiceSheet({
  visible, title, choices, selectedKey, onChoose, onClose,
}: {
  visible: boolean; title: string; choices: Choice[]; selectedKey: string | null;
  onChoose: (key: string) => void; onClose: () => void;
}) {
  const { colors } = useTheme();
  return (
    <BottomSheet visible={visible} title={title} onClose={onClose}>
      <View accessibilityRole="radiogroup" accessibilityLabel={title}>
        {choices.map((c, i) => {
          const on = c.key === selectedKey;
          return (
            <AnimatedPressable
              key={c.key}
              onPress={() => { onChoose(c.key); onClose(); }}
              dimTo={0.55} scaleTo={1}
              accessibilityRole="radio"
              accessibilityLabel={c.label}
              accessibilityState={{ checked: on, selected: on }}
              style={{
                minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10,
                borderTopWidth: i === 0 ? 0 : 1, borderTopColor: colors.line,
              }}
            >
              <Text
                style={{ flex: 1, fontFamily: on ? 'HankenGrotesk_700Bold' : 'HankenGrotesk_500Medium', fontSize: 16, lineHeight: 21, color: colors.ink }}
              >
                {c.label}
              </Text>
              {on ? <Icon name="check" size={18} color={colors.coral} /> : <View style={{ width: 18 }} />}
            </AnimatedPressable>
          );
        })}
      </View>
    </BottomSheet>
  );
}
