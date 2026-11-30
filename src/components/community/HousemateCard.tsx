import React, { useMemo } from 'react';
import { View, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Text } from '@/components/Text';
import Icon from '@/components/Icon';
import Skeleton from '@/components/Skeleton';
import AnimatedPressable from '@/components/AnimatedPressable';
import { SecondaryButton, TextButton, CARD_RADIUS, SOFT_RADIUS } from '@/components/housing/parts';
import { useTheme } from '@/lib/ThemeContext';
import { NOTE_MAX, genderLabel, lookingForParts, type BoardCard } from '@/lib/housemates';
import type { ColorTokens } from '@/theme/tokens';
import type { RootStackParamList } from '@/navigation/RootNavigator';
import { Avatar, BOLD, GUTTER, TITLE_FONT } from './ui';

type Nav = NativeStackNavigationProp<RootStackParamList>;

// What the card needs. The form's preview may not have a budget or move-in month yet.
export type HousemateCardData = Omit<BoardCard, 'budget_aed' | 'move_in_month' | 'updated_at'> & {
  budget_aed: number | null; move_in_month: string | null;
};

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

// One housemate card in the v2 look (design/handoff/README.md: cards radius 22 with a line border, tags as one
// " · " text line, the secondary filled button for Message). Used by the board, a university community's
// Housemates section and the preview on "My housemate card" (`preview`: the same card with no actions).
export default function HousemateCard({
  card, avatarUrl, busy = false, onMessage, onReport, onBlock, preview = false, style,
}: {
  card: HousemateCardData; avatarUrl?: string | null; busy?: boolean;
  onMessage?: () => void; onReport?: () => void; onBlock?: () => void; preview?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const s = useMemo(() => styles(colors), [colors]);
  const first = firstName(card.display_name);
  const meta = [genderLabel(card.gender), card.university].filter(Boolean).join(' · ');
  const [lead, ...rest] = lookingForParts(card);
  const home = card.residence_id && card.residence_name
    ? `${card.spots_needed ? `Needs ${card.spots_needed} more for ` : 'Looking at '}${card.residence_name}`
    : null;

  return (
    <View style={[s.card, style]}>
      <View style={s.head}>
        <Avatar name={card.display_name} url={avatarUrl} size={48} />
        <View style={s.headText}>
          <Text style={s.name} numberOfLines={1}>{first}</Text>
          {meta ? <Text style={s.meta} numberOfLines={1}>{meta}</Text> : null}
        </View>
      </View>

      {lead ? (
        <Text style={s.looking}>
          <Text style={s.lookingLead}>{lead}</Text>
          {rest.map((p, i) => <Text key={`${p}-${i}`}>{` · ${p}`}</Text>)}
        </Text>
      ) : null}

      {home ? (
        preview ? (
          <View style={s.homeRow}>
            <Icon name="home" size={15} color={colors.mintText} />
            <Text style={s.homeText} numberOfLines={2}>{home}</Text>
          </View>
        ) : (
          <AnimatedPressable
            onPress={() => navigation.navigate('ResidenceDetail', { residenceId: card.residence_id! })}
            dimTo={0.55} scaleTo={1}
            accessibilityRole="link"
            accessibilityLabel={`${home}. Open the listing`}
            style={s.homeRow}
          >
            <Icon name="home" size={15} color={colors.mintText} />
            <Text style={[s.homeText, s.homeLink]} numberOfLines={2}>{home}</Text>
          </AnimatedPressable>
        )
      ) : null}

      {card.note ? <Text style={s.bio} numberOfLines={3}>{card.note.slice(0, NOTE_MAX)}</Text> : null}

      {preview ? (
        // The same button, drawn but not tappable: on the board, other students see it here.
        <View style={s.messageFake} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Icon name="message-circle" size={16} color={colors.coral} />
          <Text style={s.messageFakeText}>{`Message ${first}`}</Text>
        </View>
      ) : (
        <>
          {onMessage ? (
            <SecondaryButton label={`Message ${first}`} icon="message-circle" onPress={onMessage} loading={busy} height={48} style={s.message} />
          ) : null}
          {onReport || onBlock ? (
            <View style={s.safetyRow}>
              {onReport ? <TextButton label="Report" onPress={onReport} color={colors.inkSoft} accessibilityLabel={`Report ${card.display_name}`} /> : null}
              {onBlock ? <TextButton label="Block" onPress={onBlock} color={colors.inkSoft} accessibilityLabel={`Block ${card.display_name}`} /> : null}
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

// Loading cards in the same shape (avatar, name and meta, the looking-for line, bio, the Message button).
export function HousemateCardSkeletons({ count = 2 }: { count?: number }) {
  const { colors } = useTheme();
  const s = useMemo(() => styles(colors), [colors]);
  return (
    <View accessibilityLabel="Loading housemates">
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={s.card}>
          <View style={s.head}>
            <Skeleton style={{ width: 48, height: 48, borderRadius: 24 }} />
            <View style={[s.headText, { gap: 6 }]}>
              <Skeleton style={{ height: 16, width: '35%' }} />
              <Skeleton style={{ height: 12, width: '60%' }} />
            </View>
          </View>
          <Skeleton style={{ height: 14, width: '85%', marginTop: 4 }} />
          <View style={{ gap: 6, marginTop: 6 }}>
            <Skeleton style={{ height: 14, width: '95%' }} />
            <Skeleton style={{ height: 14, width: '70%' }} />
          </View>
          <Skeleton style={{ height: 48, borderRadius: SOFT_RADIUS, marginTop: 12 }} />
        </View>
      ))}
    </View>
  );
}

function styles(colors: ColorTokens) {
  return StyleSheet.create({
    card: {
      backgroundColor: colors.white, borderRadius: CARD_RADIUS, borderWidth: 1, borderColor: colors.line,
      marginHorizontal: GUTTER, marginBottom: 12, padding: 16, gap: 8,
    },
    head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    headText: { flex: 1, minWidth: 0 },
    name: { fontFamily: TITLE_FONT, fontSize: 17, letterSpacing: -0.3, color: colors.ink },
    meta: { fontSize: 13.5, color: colors.inkSoft, marginTop: 1 },
    looking: { fontFamily: 'HankenGrotesk_600SemiBold', fontSize: 13.5, lineHeight: 19, color: colors.inkSoft, marginTop: 2 },
    lookingLead: { fontFamily: BOLD, color: colors.ink },
    homeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, alignSelf: 'flex-start' },
    homeText: { flexShrink: 1, fontFamily: BOLD, fontSize: 13.5, color: colors.mintText },
    homeLink: { textDecorationLine: 'underline' },
    bio: { fontSize: 14.5, lineHeight: 21, color: colors.inkBody },
    message: { marginTop: 4 },
    messageFake: {
      height: 48, marginTop: 4, borderRadius: SOFT_RADIUS, backgroundColor: colors.coralSoft,
      flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    },
    messageFakeText: { fontFamily: BOLD, fontSize: 15, color: colors.coral },
    safetyRow: { flexDirection: 'row', justifyContent: 'center', gap: 28, marginBottom: -6 },
  });
}
