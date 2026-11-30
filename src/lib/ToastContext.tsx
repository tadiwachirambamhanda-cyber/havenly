import { RN_TOAST_IN } from '@/theme/motion';
import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '@/components/Icon';
import { useTheme } from '@/lib/ThemeContext';
import type { ColorTokens } from '@/theme/tokens';

type ToastType = 'success' | 'error';
// One short button inside the toast, such as "Undo".
export interface ToastAction { label: string; onPress: () => void }
interface ToastState { message: string; type: ToastType; key: number; action?: ToastAction }
interface ToastContextValue { showToast: (message: string, type?: ToastType, action?: ToastAction) => void }

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

// How long a toast stays: a little longer when it carries a button, so there is time to reach it.
const SHOW_MS = 2600;
const SHOW_WITH_ACTION_MS = 5000;

// Lightweight, self-dismissing feedback for routine success/error messages —
// keeps native Alert.alert reserved for things that actually need a
// confirmation (logout, delete, block) rather than every status message.
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [translateY] = useState(() => new Animated.Value(-80));
  const [opacity] = useState(() => new Animated.Value(0));
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The key of the toast whose button was already pressed, so a double tap runs the action only once.
  const usedActionRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, type: ToastType = 'success', action?: ToastAction) => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    const key = Date.now();
    setToast({ message, type, key, action });
    translateY.setValue(-80);
    opacity.setValue(0);
    Animated.parallel([
      Animated.timing(translateY, { toValue: 0, useNativeDriver: true, ...RN_TOAST_IN }),
      Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true }),
    ]).start();
    // iOS has no live regions, so the toast is read out here. Android and the web read it through the
    // live region on the toast itself.
    if (Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibility(action ? `${message}. ${action.label} button.` : message);
    }
    timeoutRef.current = setTimeout(() => {
      Animated.parallel([
        Animated.timing(translateY, { toValue: -80, duration: 220, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0, duration: 220, useNativeDriver: true }),
      // Only the toast that is still showing may clear itself: a newer toast that appeared during this hide must stay.
      ]).start(({ finished }) => { if (finished) setToast((current) => (current && current.key === key ? null : current)); });
    }, action ? SHOW_WITH_ACTION_MS : SHOW_MS);
  }, [translateY, opacity]);

  const pressAction = useCallback((shown: ToastState) => {
    if (!shown.action || usedActionRef.current === shown.key) return;
    usedActionRef.current = shown.key;
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    // Hide this toast first: the action may show a new toast of its own (for example an error).
    setToast((current) => (current && current.key === shown.key ? null : current));
    shown.action.onPress();
  }, []);

  const value = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast && (
        <Animated.View
          key={toast.key}
          // Without a button the toast never takes a tap. With one, only the button does: the rest of the
          // screen around and behind the pill stays usable.
          pointerEvents={toast.action ? 'box-none' : 'none'}
          accessibilityLiveRegion="polite"
          style={[styles.container, { top: insets.top + 10, opacity, transform: [{ translateY }] }]}
        >
          <View
            pointerEvents="box-none"
            style={[styles.pill, toast.type === 'error' && styles.pillError, toast.action && styles.pillWithAction]}
          >
            {/* The icon and message never take a tap, so only the button blocks the screen behind. */}
            <View pointerEvents="none" style={styles.message}>
              <Icon
                name={toast.type === 'error' ? 'alert-circle' : 'check-circle'}
                size={15}
                color={toast.type === 'error' ? colors.coral : colors.ink}
              />
              <Text style={styles.text} numberOfLines={2}>{toast.message}</Text>
            </View>
            {toast.action ? (
              <Pressable
                onPress={() => pressAction(toast)}
                accessibilityRole="button"
                accessibilityLabel={toast.action.label}
                style={({ pressed }) => [styles.action, pressed && styles.actionPressed]}
              >
                <Text style={styles.actionText}>{toast.action.label}</Text>
              </Pressable>
            ) : null}
          </View>
        </Animated.View>
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within a ToastProvider');
  return ctx;
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    container: { position: 'absolute', left: 16, right: 16, alignItems: 'center', zIndex: 999 },
    pill: {
      flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.white,
      borderRadius: 100, paddingVertical: 12, paddingHorizontal: 16, maxWidth: 420,
      borderWidth: 1, borderColor: colors.line,
    },
    pillError: { borderColor: colors.coralSoft },
    // The 44px button sets the height, so the pill stays about its usual size.
    pillWithAction: { paddingVertical: 0, paddingRight: 4 },
    message: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
    text: { fontSize: 13, fontWeight: '600', color: colors.ink, flexShrink: 1 },
    // Berry text on the pill's surface (coral is the accent as text): readable in both themes.
    action: { minHeight: 44, minWidth: 44, paddingHorizontal: 12, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
    actionPressed: { backgroundColor: colors.coralSoft },
    actionText: { fontFamily: 'HankenGrotesk_700Bold', fontSize: 14, color: colors.coral },
  });
}
