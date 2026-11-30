import React, { useCallback, useMemo, useState } from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { useRoute, useFocusEffect, type RouteProp } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '@/components/Text';
import Icon, { type IconName } from '@/components/Icon';
import AnimatedPressable from '@/components/AnimatedPressable';
import { StateBlock, TextButton } from '@/components/housing/parts';
import { useGoing } from '@/components/community/EventCard';
import { BerryGradient } from '@/components/community/campus';
import { useSafetyMenu } from '@/components/community/SafetyMenu';
import { BOLD, CardSkeletons, Content, GUTTER, Pill, ScreenTop, TITLE_FONT } from '@/components/community/ui';
import { useTheme } from '@/lib/ThemeContext';
import { eventDateBlock, eventWhen, goingLine, isUpcoming } from '@/lib/community';
import { fetchEvent, type EventRow } from '@/lib/communityApi';
import { openInMaps } from '@/lib/maps';
import type { ColorTokens } from '@/theme/tokens';
import type { RootStackParamList } from '@/navigation/RootNavigator';

type Route = RouteProp<RootStackParamList, 'EventDetail'>;

// One event (F22): when and where, Going (+1, tap again to take it back) and Report.
// v2 look: a berry date block beside the title, a white card of rows and the Going toggle in a fixed bottom bar.
export default function EventDetailScreen() {
  const { eventId } = useRoute<Route>().params;
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const s = useMemo(() => styles(colors), [colors]);
  const [event, setEvent] = useState<EventRow | null | undefined | 'failed'>(undefined);

  const load = useCallback(async () => {
    try { setEvent(await fetchEvent(eventId)); } catch { setEvent('failed'); }
  }, [eventId]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const setList = useCallback((u: (prev: EventRow[]) => EventRow[]) => {
    setEvent((prev) => (prev && prev !== 'failed' ? u([prev])[0] ?? prev : prev));
  }, []);
  const going = useGoing(setList);
  const menu = useSafetyMenu();

  const loaded = event && event !== 'failed' ? event : null;
  const more = loaded ? (
    <AnimatedPressable onPress={() => menu.open({ type: 'event', id: loaded.id })} style={s.more} accessibilityRole="button" accessibilityLabel="More options for this event">
      <Icon name="more-horizontal" size={20} color={colors.ink} />
    </AnimatedPressable>
  ) : undefined;

  const row = (icon: IconName, label: string, value: string, extra?: React.ReactNode, first?: boolean) => (
    <View style={[s.row, !first && s.divider]}>
      <Icon name={icon} size={18} color={colors.coral} style={{ marginTop: 2 }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.rowLabel}>{label}</Text>
        <Text style={s.rowValue}>{value}</Text>
        {extra}
      </View>
    </View>
  );

  const upcoming = loaded ? isUpcoming(loaded.event_date) : false;
  const on = loaded ? going.going.has(loaded.id) : false;
  const block = loaded ? eventDateBlock(loaded.event_date) : null;

  return (
    <View style={s.container}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 10, paddingBottom: 32 }}>
        <Content>
          <ScreenTop title="Event" right={more} />
          {event === undefined ? <CardSkeletons count={2} height={140} /> : event === 'failed' ? (
            <StateBlock icon="alert-circle" kind="error" title="We could not load this event" body="Check your connection and try again."
              primary={{ label: 'Try again', onPress: () => { setEvent(undefined); load(); } }} />
          ) : event === null || !block ? (
            <StateBlock icon="calendar" title="This event is no longer available" body="It may have been removed by the team." />
          ) : (
            <>
              <View style={s.hero}>
                {/* Decorative: the When row says the date in words. */}
                <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  <BerryGradient style={s.date}>
                    <Text style={s.dateMonth}>{block.month}</Text>
                    <Text style={s.dateDay}>{block.date}</Text>
                    <Text style={s.dateWeekday}>{block.day}</Text>
                  </BerryGradient>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.title} accessibilityRole="header">{event.title}</Text>
                  <Text style={s.host} numberOfLines={2}>{event.community?.name ? `For ${event.community.name}` : 'For every student'}</Text>
                </View>
              </View>

              <View style={s.card}>
                {row('calendar', 'When', `${eventWhen(event.event_date)} (Dubai time)`, undefined, true)}
                {row('map-pin', 'Where', event.location, (
                  <TextButton
                    label="Open in Maps"
                    onPress={() => openInMaps({ label: `${event.location}, Dubai`, latitude: event.latitude, longitude: event.longitude })}
                    accessibilityLabel={`Open ${event.location} in Maps`}
                  />
                ))}
                {/* Events are added by the team (F22); the community is who it is for, said under the title. */}
                {row('user', 'Hosted by', 'Havenly team')}
                {row('users', 'Going', goingLine(event.going_count))}
              </View>

              {event.description ? (
                <>
                  <Text style={s.sectionLabel} accessibilityRole="header">About</Text>
                  <Text style={s.body}>{event.description}</Text>
                </>
              ) : null}
            </>
          )}
        </Content>
      </ScrollView>

      {loaded ? (
        <View style={[s.bar, { paddingBottom: insets.bottom + 12 }]}>
          <Content>
            {upcoming ? (
              <Pill
                label={on ? 'Going' : 'I’m going'} icon={on ? 'check' : undefined} tone={on ? 'mintFill' : 'soft'} selected={on}
                onPress={() => going.toggle(loaded)} height={54}
                accessibilityLabel={on ? 'Going. Tap to take it back' : 'I’m going'}
              />
            ) : <Text style={s.finished}>This event has finished.</Text>}
          </Content>
        </View>
      ) : null}
      {menu.element}
    </View>
  );
}

function styles(colors: ColorTokens) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.sand },
    more: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
    hero: { flexDirection: 'row', gap: 16, alignItems: 'center', paddingHorizontal: GUTTER, paddingTop: 4, paddingBottom: 18 },
    date: { width: 78, borderRadius: 18, alignItems: 'center', justifyContent: 'center', paddingVertical: 10 },
    dateMonth: { fontFamily: BOLD, fontSize: 12, letterSpacing: 0.8, textTransform: 'uppercase', color: '#FFFFFF' },
    dateDay: { fontFamily: TITLE_FONT, fontSize: 32, lineHeight: 36, letterSpacing: -0.6, color: '#FFFFFF' },
    dateWeekday: { fontFamily: BOLD, fontSize: 11, letterSpacing: 0.6, color: '#FFFFFF', opacity: 0.85 },
    title: { fontFamily: TITLE_FONT, fontSize: 24, lineHeight: 29, letterSpacing: -0.5, color: colors.ink },
    host: { fontSize: 14, color: colors.inkSoft, marginTop: 4 },
    card: { marginHorizontal: GUTTER, backgroundColor: colors.white, borderRadius: 22, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 16 },
    row: { minHeight: 52, flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 14 },
    divider: { borderTopWidth: 1, borderTopColor: colors.line },
    rowLabel: { fontSize: 13, color: colors.inkSoft },
    rowValue: { fontFamily: BOLD, fontSize: 15, lineHeight: 21, color: colors.ink, marginTop: 1 },
    sectionLabel: { fontFamily: BOLD, fontSize: 13, letterSpacing: 0.6, textTransform: 'uppercase', color: colors.inkSoft, paddingHorizontal: GUTTER, marginTop: 22, marginBottom: 8 },
    body: { fontSize: 15, lineHeight: 22, color: colors.inkBody, paddingHorizontal: GUTTER },
    bar: { backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.line, paddingHorizontal: GUTTER, paddingTop: 12 },
    finished: { fontFamily: BOLD, fontSize: 15, color: colors.inkSoft, textAlign: 'center', paddingVertical: 14 },
  });
}
