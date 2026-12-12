import React, { useCallback, useMemo, useState } from 'react';
import { View, StyleSheet, FlatList } from 'react-native';
import { Text } from '@/components/Text';
import { TextButton } from '@/components/housing/parts';
import ScreenHeader, { CARD_RADIUS_V2 } from '@/components/ScreenHeader';
import { useFocusEffect } from '@react-navigation/native';
import { Image } from 'expo-image';
import InitialsAvatar from '@/components/InitialsAvatar';
import { supabase } from '@/lib/supabase';
import { PROFILE_COLUMNS } from '@/lib/dbColumns';
import { useAuth } from '@/lib/AuthContext';
import { useTheme } from '@/lib/ThemeContext';
import { haptics } from '@/lib/haptics';
import type { ColorTokens } from '@/theme/tokens';
import EmptyState from '@/components/EmptyState';
import PersonRowSkeleton from '@/components/PersonRowSkeleton';
import SwipeToAction from '@/components/SwipeToAction';
import type { Profile } from '@/types';

export default function BlockedUsersScreen() {
  const { session } = useAuth();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [blocked, setBlocked] = useState<Profile[]>([]);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const myId = session?.user.id;
    if (!myId) return;
    const { data: blocks } = await supabase.from('blocked_users').select('blocked_id').eq('blocker_id', myId);
    const blockedIds = (blocks ?? []).map((b) => b.blocked_id);
    if (!blockedIds.length) { setBlocked([]); setLoaded(true); return; }
    const { data: profiles } = await supabase.from('profiles').select(PROFILE_COLUMNS).in('id', blockedIds);
    setBlocked((profiles as Profile[]) ?? []);
    setLoaded(true);
  }, [session]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const unblock = async (blockedId: string) => {
    const myId = session?.user.id;
    if (!myId) return;
    haptics.tap();
    await supabase.from('blocked_users').delete().eq('blocker_id', myId).eq('blocked_id', blockedId);
    setBlocked((prev) => prev.filter((p) => p.id !== blockedId));
  };

  return (
    <View style={styles.container}>
      <ScreenHeader title="Blocked accounts" />
      <FlatList
        data={blocked}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.content}
        // One white card: each row draws its part of the card (top corners on the first, bottom on the last).
        renderItem={({ item, index }) => (
          <View style={[styles.cardPart, index === 0 && styles.cardTop, index === blocked.length - 1 && styles.cardBottom, index > 0 && styles.rowDivider]}>
          <SwipeToAction actionLabel="Unblock" onAction={() => unblock(item.id)}>
            <View style={styles.row}>
              {item.avatar_url ? (
                <Image source={{ uri: item.avatar_url }} style={styles.avatar} transition={200} />
              ) : (
                <InitialsAvatar name={item.display_name} style={styles.avatar} />
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{item.display_name}</Text>
                <Text style={styles.handle}>@{item.username}</Text>
              </View>
              <TextButton label="Unblock" onPress={() => unblock(item.id)} accessibilityLabel={`Unblock ${item.display_name}`} style={{ alignSelf: 'center' }} />
            </View>
          </SwipeToAction>
          </View>
        )}
        ListEmptyComponent={loaded ? <EmptyState icon="shield-check" text="You haven't blocked anyone." /> : <PersonRowSkeleton count={3} />}
      />
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.sand },
  content: { paddingHorizontal: 20, paddingBottom: 40, width: '100%', maxWidth: 680, alignSelf: 'center' },
  cardPart: { backgroundColor: colors.white, borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  cardTop: { borderTopWidth: 1, borderTopLeftRadius: CARD_RADIUS_V2, borderTopRightRadius: CARD_RADIUS_V2 },
  cardBottom: { borderBottomWidth: 1, borderBottomLeftRadius: CARD_RADIUS_V2, borderBottomRightRadius: CARD_RADIUS_V2 },
  rowDivider: { borderTopWidth: 1, borderTopColor: colors.line },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingHorizontal: 16, paddingVertical: 10,
    backgroundColor: colors.white,
  },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  name: { fontFamily: 'HankenGrotesk_700Bold', fontSize: 15, color: colors.ink },
  handle: { fontSize: 13, color: colors.inkSoft, marginTop: 2 },
  });
}
