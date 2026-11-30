import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FlatList, Modal, Platform, Pressable, StyleSheet, View, useWindowDimensions,
  type GestureResponderEvent, type NativeScrollEvent, type NativeSyntheticEvent,
} from 'react-native';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { Text } from '@/components/Text';
import Icon, { type IconName } from '@/components/Icon';

// Full-screen photos for a listing: black background, swipe between photos, "2 / 5", a close
// button top left. On a phone: pinch or double-tap to zoom, drag to look around while zoomed.
// On the web: arrow buttons and keys, Escape or a click on the photo closes.
//
// react-native-gesture-handler is not in the project, so pinch and pan use React Native's own
// responder system. Nothing here can trap the student: the close button sits above the photos,
// Android's back button closes, and while zoomed in paging is paused (zoom back out to swipe).

// The full-screen viewer is black in both themes, like every photo viewer, so photos read true.
const VIEWER_BG = '#000000';
const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.5;
const DOUBLE_TAP_MS = 280;
const isWeb = Platform.OS === 'web';

// Render it only while open (the listing page mounts it when a photo is tapped).
interface Props {
  photos: string[];
  initialIndex: number;
  // Used in each photo's label: "Photo 2 of 5, <title>".
  title: string;
  onClose: () => void;
}

export default function PhotoViewer({ photos, initialIndex, title, onClose }: Props) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const listRef = useRef<FlatList<string>>(null);
  const [index, setIndex] = useState(initialIndex);
  const [zoomed, setZoomed] = useState(false);

  const goTo = useCallback((next: number) => {
    const i = Math.max(0, Math.min(photos.length - 1, next));
    setIndex(i);
    listRef.current?.scrollToIndex({ index: i, animated: !reduceMotion });
  }, [photos.length, reduceMotion]);

  // Web: Escape closes, arrow keys move between photos.
  useEffect(() => {
    if (!isWeb || typeof document === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') goTo(index + 1);
      else if (e.key === 'ArrowLeft') goTo(index - 1);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [index, goTo, onClose]);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / width);
    if (i >= 0 && i < photos.length) setIndex((cur) => (cur === i ? cur : i));
  };

  if (photos.length === 0) return null;

  return (
    <Modal
      visible
      transparent={false}
      animationType={reduceMotion ? 'none' : 'fade'}
      onRequestClose={onClose}
      statusBarTranslucent
      supportedOrientations={['portrait']}
    >
      <StatusBar style="light" />
      <View style={styles.root} accessibilityViewIsModal>
        <FlatList
          ref={listRef}
          data={photos}
          horizontal
          pagingEnabled
          scrollEnabled={!zoomed}
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={initialIndex}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          keyExtractor={(url, i) => `${url}-${i}`}
          onScroll={onScroll}
          scrollEventThrottle={32}
          renderItem={({ item, index: i }) => (
            <ZoomablePhoto
              uri={item}
              width={width}
              height={height}
              label={`Photo ${i + 1} of ${photos.length}, ${title}`}
              active={i === index}
              reduceMotion={reduceMotion}
              onZoomChange={setZoomed}
              onWebPress={onClose}
            />
          )}
        />

        <View style={[styles.topBar, { top: insets.top + 8 }]} pointerEvents="box-none">
          <RoundButton icon="x" label="Close photos" onPress={onClose} />
          <View style={styles.count} accessibilityLiveRegion="polite">
            <Text style={styles.countText} accessibilityLabel={`Photo ${index + 1} of ${photos.length}`}>
              {index + 1} / {photos.length}
            </Text>
          </View>
          <View style={{ width: 44 }} />
        </View>

        {isWeb && photos.length > 1 ? (
          <>
            {index > 0 ? (
              <View style={[styles.side, { left: 16, top: height / 2 - 22 }]}>
                <RoundButton icon="chevron-left" label="Previous photo" onPress={() => goTo(index - 1)} />
              </View>
            ) : null}
            {index < photos.length - 1 ? (
              <View style={[styles.side, { right: 16, top: height / 2 - 22 }]}>
                <RoundButton icon="chevron-right" label="Next photo" onPress={() => goTo(index + 1)} />
              </View>
            ) : null}
          </>
        ) : null}
      </View>
    </Modal>
  );
}

function RoundButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      style={({ pressed }) => [styles.round, pressed && { opacity: 0.6 }]}
    >
      <Icon name={icon} size={20} color="#FFFFFF" />
    </Pressable>
  );
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

interface ZoomProps {
  uri: string;
  width: number;
  height: number;
  label: string;
  active: boolean;
  reduceMotion: boolean;
  onZoomChange: (zoomed: boolean) => void;
  onWebPress: () => void;
}

// One photo that can be pinched, double-tapped and dragged while zoomed.
function ZoomablePhoto({ uri, width, height, label, active, reduceMotion, onZoomChange, onWebPress }: ZoomProps) {
  const scale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  // Gesture bookkeeping lives in a ref: it changes on every touch move and must not re-render.
  const gesture = useRef({
    startScale: 1, startTx: 0, startTy: 0, startDist: 0, startMidX: 0, startMidY: 0,
    startX: 0, startY: 0, moved: false, pinching: false, lastTap: 0, touchStart: 0, current: 1,
  });

  const animate = useCallback((s: number, x: number, y: number) => {
    if (reduceMotion) { scale.set(s); tx.set(x); ty.set(y); }
    else {
      const t = { duration: 220 };
      scale.set(withTiming(s, t)); tx.set(withTiming(x, t)); ty.set(withTiming(y, t));
    }
    gesture.current.current = s;
    onZoomChange(s > 1.01);
  }, [reduceMotion, scale, tx, ty, onZoomChange]);

  // Leaving a photo resets its zoom, so the next visit starts whole.
  useEffect(() => {
    const g = gesture.current;
    if (!active && g.current !== 1) { scale.set(1); tx.set(0); ty.set(0); g.current = 1; }
  }, [active, scale, tx, ty]);

  const bounds = (s: number) => ({ x: ((s - 1) * width) / 2, y: ((s - 1) * height) / 2 });

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }],
  }));

  const image = (
    <Animated.View style={[{ width, height }, animatedStyle]}>
      <Image
        source={{ uri }}
        style={{ width, height }}
        contentFit="contain"
        transition={reduceMotion ? 0 : 200}
        accessibilityIgnoresInvertColors
      />
    </Animated.View>
  );

  if (isWeb) {
    return (
      <Pressable onPress={onWebPress} style={{ width, height }} accessibilityRole="button" accessibilityLabel={`${label}. Click to close.`}>
        {image}
      </Pressable>
    );
  }

  const dist = (e: GestureResponderEvent) => {
    const [a, b] = e.nativeEvent.touches;
    return Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
  };
  const mid = (e: GestureResponderEvent) => {
    const [a, b] = e.nativeEvent.touches;
    return { x: (a.pageX + b.pageX) / 2, y: (a.pageY + b.pageY) / 2 };
  };

  const beginPinch = (e: GestureResponderEvent) => {
    const g = gesture.current;
    g.pinching = true;
    g.startDist = dist(e) || 1;
    const m = mid(e);
    g.startMidX = m.x; g.startMidY = m.y;
    g.startScale = g.current; g.startTx = tx.get(); g.startTy = ty.get();
  };

  const onGrant = (e: GestureResponderEvent) => {
    const g = gesture.current;
    g.moved = false;
    g.touchStart = Date.now();
    g.startX = e.nativeEvent.pageX; g.startY = e.nativeEvent.pageY;
    g.startScale = g.current; g.startTx = tx.get(); g.startTy = ty.get();
    if (e.nativeEvent.touches.length >= 2) beginPinch(e);
  };

  const onMove = (e: GestureResponderEvent) => {
    const g = gesture.current;
    const touches = e.nativeEvent.touches;
    if (touches.length >= 2) {
      if (!g.pinching) beginPinch(e);
      g.moved = true;
      const s = clamp((g.startScale * dist(e)) / g.startDist, 1, MAX_SCALE);
      const m = mid(e);
      const b = bounds(s);
      scale.set(s);
      tx.set(clamp(g.startTx + (m.x - g.startMidX), -b.x, b.x));
      ty.set(clamp(g.startTy + (m.y - g.startMidY), -b.y, b.y));
      g.current = s;
      return;
    }
    if (g.pinching) {
      // One finger lifted mid-pinch: carry on as a drag from here.
      g.pinching = false;
      g.startX = e.nativeEvent.pageX; g.startY = e.nativeEvent.pageY;
      g.startTx = tx.get(); g.startTy = ty.get();
    }
    const dx = e.nativeEvent.pageX - g.startX;
    const dy = e.nativeEvent.pageY - g.startY;
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) g.moved = true;
    if (g.current > 1.01) {
      const b = bounds(g.current);
      tx.set(clamp(g.startTx + dx, -b.x, b.x));
      ty.set(clamp(g.startTy + dy, -b.y, b.y));
    }
  };

  const onRelease = (e: GestureResponderEvent) => {
    const g = gesture.current;
    const wasPinch = g.pinching;
    g.pinching = false;
    if (!g.moved && !wasPinch && Date.now() - g.touchStart < 300) {
      const now = Date.now();
      if (now - g.lastTap < DOUBLE_TAP_MS) {
        g.lastTap = 0;
        if (g.current > 1.01) animate(1, 0, 0);
        else {
          // Zoom towards the tapped point.
          const s = DOUBLE_TAP_SCALE;
          const b = bounds(s);
          const x = clamp((width / 2 - e.nativeEvent.locationX) * (s - 1), -b.x, b.x);
          const y = clamp((height / 2 - e.nativeEvent.locationY) * (s - 1), -b.y, b.y);
          animate(s, x, y);
        }
        return;
      }
      g.lastTap = now;
      return;
    }
    if (g.current <= 1.01) animate(1, 0, 0);
    else onZoomChange(true);
  };

  return (
    <View
      style={{ width, height, overflow: 'hidden' }}
      accessible
      accessibilityLabel={label}
      accessibilityHint="Pinch to zoom in"
      onStartShouldSetResponder={() => true}
      // Take over from the photo list when pinching, or when dragging a zoomed photo.
      onMoveShouldSetResponderCapture={(e) => e.nativeEvent.touches.length >= 2 || gesture.current.current > 1.01}
      onResponderGrant={onGrant}
      onResponderMove={onMove}
      onResponderRelease={onRelease}
      onResponderTerminate={() => { const g = gesture.current; g.pinching = false; if (g.current <= 1.01) animate(1, 0, 0); }}
      // Keep the gesture while pinching or zoomed, so the list does not scroll underneath.
      onResponderTerminationRequest={() => !(gesture.current.pinching || gesture.current.current > 1.01)}
    >
      {image}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: VIEWER_BG },
  topBar: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  // Dark and outlined, so the buttons and the count stay readable over a bright photo too.
  round: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.55)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)',
    alignItems: 'center', justifyContent: 'center',
  },
  count: { paddingHorizontal: 12, minHeight: 30, borderRadius: 8, justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.55)' },
  countText: { color: '#FFFFFF', fontFamily: 'HankenGrotesk_700Bold', fontSize: 14, fontVariant: ['tabular-nums'] },
  side: { position: 'absolute' },
});
