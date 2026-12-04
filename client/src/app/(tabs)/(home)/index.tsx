import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ArrowUpRight, CalendarPlus, CalendarSearch, ChevronRight, ListChecks, Sparkles } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated';

import { ConversationRow, RowGroup, RowSep } from '@/components/ConversationRow';
import { DiscoverFeed } from '@/components/DiscoverFeed';
import { DemoBanner, EmptyState, ErrorState, ListSkeleton, OfflineBanner } from '@/components/States';
import { ListGroup, ListRow, Pill, T } from '@/components/ui';
import { api, demoMode } from '@/data/api';
import { isShownAsAgreed } from '@/data/consent';
import { dateTile, eventTitle, isUpcoming } from '@/data/events';
import { offset } from '@/data/format';
import { useStore } from '@/data/store';
import type { EventSummary } from '@/data/types';
import { color, font, icon, layout, radius, space } from '@/theme';
import { haptic, iosBottomSearch, isIOS } from '@/theme/platform';

/**
 * Home: events, each holding its conversations (PRD 7.1: the agent's output is the home screen).
 * Top: who to follow up with first at the latest ranked event, then open promises.
 */
export default function Events() {
  const { events, conversations, refresh, status, load, online } = useStore();
  const [query, setQuery] = useState('');
  const { view: viewParam } = useLocalSearchParams<{ view?: string }>();
  const [view, setView] = useState<'mine' | 'discover'>(viewParam === 'discover' ? 'discover' : 'mine');
  const [seenView, setSeenView] = useState(viewParam);
  if (viewParam !== seenView) {
    setSeenView(viewParam);
    if (viewParam === 'discover' || viewParam === 'mine') setView(viewParam);
  }
  const [refreshing, setRefreshing] = useState(false);
  const ranking = useRef(new Set<string>());

  // Fresh every time the tab is shown (check-ins, new conversations, planned events).
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  // The ranking agent runs by itself when an event's goal or conversations changed.
  useEffect(() => {
    const stale = events.filter((e) => e.rankingStale && !ranking.current.has(e.id)).slice(0, 2);
    for (const e of stale) {
      ranking.current.add(e.id);
      api
        .rank(e.id)
        .then(() => refresh())
        .catch(() => undefined);
    }
  }, [events, refresh]);

  const q = query.trim().toLowerCase();
  const matches = useMemo(() => {
    if (!q) return [];
    return conversations.filter(
      (c) =>
        isShownAsAgreed(c) &&
        [c.title, c.contact?.name, c.contact?.company, c.contact?.role, ...c.tags, ...(c.summary.kind === 'points' ? [...c.summary.who, ...c.summary.discussed, ...c.summary.followUp].map((p) => p.text) : [])]
          .join(' ')
          .toLowerCase()
          .includes(q),
    );
  }, [conversations, q]);

  const upcoming = events.filter((e) => isUpcoming(e) && e.counts.agreed + e.counts.notRecorded === 0);
  const past = events.filter((e) => !upcoming.includes(e));
  const focus = past.find((e) => e.ranking && e.ranking.ranked.length > 0);
  const openPromises = events.reduce((n, e) => n + e.openPromises, 0);
  const attending = events.find((e) => e.attending) ?? null;

  const onRefresh = async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
    haptic.tap();
  };

  return (
    <>
      <Stack.SearchBar
        placeholder="Search people, companies, topics"
        hideWhenScrolling={!iosBottomSearch}
        tintColor={color.accent}
        allowToolbarIntegration={iosBottomSearch}
        placement={iosBottomSearch ? 'automatic' : 'stacked'}
        onChangeText={(e) => setQuery(e.nativeEvent.text)}
        onCancelButtonPress={() => setQuery('')}
      />
      {iosBottomSearch ? (
        <Stack.Toolbar placement="bottom">
          <Stack.Toolbar.SearchBarSlot />
          <Stack.Toolbar.Spacer />
          <Stack.Toolbar.Button
            variant="prominent"
            tintColor={color.accent}
            accessibilityLabel="Start recording"
            accessibilityHint="Opens the recording screen. The badge announces the recording first."
            onPress={() => {
              haptic.impact();
              router.push('/record');
            }}
          >
            Record
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
      ) : null}
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={s.content}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={color.accent} colors={[color.accent]} />}
      >
        <DemoBanner visible={demoMode} />
        <OfflineBanner visible={!online}>You are offline. New recordings wait on the phone and upload later.</OfflineBanner>

        {status === 'loading' && events.length === 0 ? <ListSkeleton /> : null}
        {status === 'unconfigured' ? (
          <ErrorState title="Server not set" body="Set EXPO_PUBLIC_API_URL in client/.env to the NetBadge server address, or EXPO_PUBLIC_DEMO=1 to try the app with sample data. Then restart the app." onRetry={load} />
        ) : null}
        {status === 'error' && events.length === 0 ? <ErrorState body="We could not load your events. They are safe; check your connection." onRetry={load} /> : null}

        {!q ? (
          <View style={s.viewSeg} accessibilityRole="tablist">
            {(
              [
                ['mine', 'My events'],
                ['discover', 'Discover'],
              ] as const
            ).map(([k, label]) => (
              <Pressable
                key={k}
                onPress={() => {
                  haptic.tap();
                  setView(k);
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: view === k }}
                style={[s.viewSegItem, view === k && s.viewSegOn]}
              >
                <T variant="label" color={view === k ? color.ink : color.secondary}>
                  {label}
                </T>
              </Pressable>
            ))}
          </View>
        ) : null}

        {!q && view === 'discover' ? (
          <DiscoverFeed />
        ) : q ? (
          matches.length ? (
            <RowGroup>
              {matches.map((c, i) => (
                <View key={c.id}>
                  {i > 0 ? <RowSep /> : null}
                  <ConversationRow c={c} />
                </View>
              ))}
            </RowGroup>
          ) : (
            <EmptyState Icon={CalendarSearch} title="No results" body={`Nothing matches “${query}”. Try a name, company or topic.`} />
          )
        ) : status === 'ready' ? (
          <>
            {attending ? <AttendingBanner e={attending} /> : null}
            {focus ? <FollowUpFirst e={focus} /> : null}

            {openPromises ? (
              <ListGroup>
                <ListRow
                  icon={<ListChecks size={22} strokeWidth={icon.stroke} color={color.ink} />}
                  title={openPromises === 1 ? '1 promise to keep' : `${openPromises} promises to keep`}
                  subtitle="Things you or the people you met said you would do"
                  chevron
                  onPress={() => router.push('/promises')}
                />
              </ListGroup>
            ) : null}

            {upcoming.length ? (
              <Section title="Coming up">
                {upcoming.map((e, i) => (
                  <View key={e.id}>
                    {i > 0 ? <View style={s.sep} /> : null}
                    <EventRow e={e} />
                  </View>
                ))}
              </Section>
            ) : null}

            {past.length ? (
              <Section title="Your events">
                {past.map((e, i) => (
                  <View key={e.id}>
                    {i > 0 ? <View style={s.sep} /> : null}
                    <EventRow e={e} />
                  </View>
                ))}
              </Section>
            ) : (
              <EmptyState
                Icon={CalendarSearch}
                title="No events yet"
                body="Record a conversation and NetBadge groups it into the event you are at, then finds the event’s details for you."
                action={{ label: 'Start a recording', onPress: () => router.push('/record') }}
              />
            )}

            <ListGroup footer="NetBadge reads your calendar or the event link, prepares you, and ranks who to follow up with against your goal.">
              <ListRow
                icon={<CalendarPlus size={22} strokeWidth={icon.stroke} color={color.ink} />}
                title="Plan an upcoming event"
                subtitle="From your calendar or a Luma / Eventbrite link"
                chevron
                onPress={() => router.push('/event/find')}
              />
            </ListGroup>
          </>
        ) : null}
      </ScrollView>
      {iosBottomSearch ? null : <RecordButton />}
    </>
  );
}

/** PRD N4 on the home screen: the top of the latest ranking, with the reason and quote. */
function FollowUpFirst({ e }: { e: EventSummary }) {
  const { get } = useStore();
  const top = e.ranking!.ranked.slice(0, 3);
  return (
    <Animated.View entering={FadeIn} style={s.focus}>
      <Pressable onPress={() => router.push(`/event/${e.id}`)} style={s.focusHead} accessibilityRole="button" accessibilityLabel={`Follow up first, ${eventTitle(e)}`}>
        <Sparkles size={16} strokeWidth={1.75} color={color.onAccent} />
        <View style={{ flex: 1 }}>
          <T variant="label" color={color.onAccent}>
            Follow up first
          </T>
          <T variant="caption" color="rgba(244,242,238,0.72)" numberOfLines={1}>
            {eventTitle(e)} · goal: {e.goal}
          </T>
        </View>
        <ChevronRight size={18} strokeWidth={1.75} color={color.onAccent} />
      </Pressable>
      {top.map((r, n) => {
        const c = get(r.conversationId);
        const name = c && isShownAsAgreed(c) ? c.contact?.name || c.title : 'Conversation';
        return (
          <Pressable
            key={r.conversationId}
            onPress={() => router.push(`/conversation/${r.conversationId}`)}
            android_ripple={{ color: 'rgba(244,242,238,0.12)' }}
            accessibilityRole="button"
            accessibilityLabel={`${n + 1}. ${name}. ${r.reason}`}
            style={({ pressed }) => [s.focusRow, pressed && isIOS && { opacity: 0.7 }]}
          >
            <View style={s.rankDot}>
              <T style={s.rankNum}>{n + 1}</T>
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <T variant="label" color={color.onAccent} numberOfLines={1}>
                {name}
              </T>
              <T variant="meta" color="rgba(244,242,238,0.86)" numberOfLines={2}>
                {r.reason}
              </T>
              <T variant="caption" color="rgba(244,242,238,0.62)" numberOfLines={1}>
                “{r.quote}” · {offset(r.t)}
              </T>
            </View>
            <ArrowUpRight size={18} strokeWidth={1.75} color={color.onAccent} />
          </Pressable>
        );
      })}
    </Animated.View>
  );
}

/** Checked in: where new conversations go, with Record one tap away. */
function AttendingBanner({ e }: { e: EventSummary }) {
  const n = e.counts.agreed + e.counts.notRecorded;
  return (
    <Pressable onPress={() => router.push(`/event/${e.id}`)} style={({ pressed }) => [s.attend, pressed && isIOS && { opacity: 0.9 }]} accessibilityRole="button" accessibilityLabel={`You are at ${eventTitle(e)}`}>
      <View style={s.attendTop}>
        <View style={s.attendDot} />
        <T variant="caption" color="rgba(244,242,238,0.8)" style={{ letterSpacing: 0.4 }}>
          YOU ARE AT
        </T>
      </View>
      <T variant="heading" color={color.onAccent} numberOfLines={2}>
        {eventTitle(e)}
      </T>
      <T variant="meta" color="rgba(244,242,238,0.8)">
        {n ? `${n} conversation${n > 1 ? 's' : ''} so far` : 'No conversations yet'} · new recordings are saved here
      </T>
      <View style={s.attendRow}>
        <Pressable
          onPress={() => {
            haptic.impact();
            router.push('/record');
          }}
          style={s.attendRecord}
          accessibilityRole="button"
          accessibilityLabel="Record a conversation at this event"
        >
          <View style={s.attendRecDot} />
          <T variant="label" color={color.accent}>
            Record
          </T>
        </Pressable>
        <View style={s.attendOpen}>
          <T variant="label" color={color.onAccent}>
            Open event
          </T>
          <ChevronRight size={16} strokeWidth={1.75} color={color.onAccent} />
        </View>
      </View>
    </Pressable>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Animated.View layout={LinearTransition.duration(220)} style={{ marginBottom: space.xl }}>
      <T variant="meta" style={s.sectionHeader} accessibilityRole="header">
        {title}
      </T>
      <View style={s.group}>{children}</View>
    </Animated.View>
  );
}

function EventRow({ e }: { e: EventSummary }) {
  const tile = dateTile(e.startsAt);
  const n = e.counts.agreed + e.counts.notRecorded;
  const meta = [e.venue || e.city, n ? `${n} conversation${n > 1 ? 's' : ''}` : null].filter(Boolean).join(' · ');
  return (
    <Pressable
      onPress={() => router.push(`/event/${e.id}`)}
      android_ripple={{ color: 'rgba(21,26,33,0.06)' }}
      accessibilityRole="button"
      accessibilityLabel={`${eventTitle(e)}. ${meta}`}
      style={({ pressed }) => [s.row, pressed && isIOS && { backgroundColor: color.chip }]}
    >
      <View style={s.tile}>
        <T style={s.tileMonth}>{tile.month}</T>
        <T style={s.tileDay}>{tile.day}</T>
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <T variant="body" style={s.title} numberOfLines={2}>
          {eventTitle(e)}
        </T>
        {meta ? (
          <T variant="meta" numberOfLines={1}>
            {meta}
          </T>
        ) : null}
        {e.top ? (
          <T variant="caption" numberOfLines={1}>
            Follow up first: {e.top.title}
          </T>
        ) : e.source === 'auto' ? (
          <T variant="caption" color={color.accent}>
            Tap to find this event’s details
          </T>
        ) : e.brief?.theme ? (
          <T variant="caption" numberOfLines={1}>
            {e.brief.theme}
          </T>
        ) : null}
        <View style={s.pills}>
          {e.goal ? <Pill label={e.goal} strong /> : null}
          {e.openPromises ? <Pill label={`${e.openPromises} promise${e.openPromises > 1 ? 's' : ''}`} /> : null}
        </View>
      </View>
      <ChevronRight size={18} strokeWidth={1.5} color={color.slate} style={{ alignSelf: 'center' }} />
    </Pressable>
  );
}

/** Primary action. Floating labelled pill, thumb-reachable. */
function RecordButton() {
  return (
    <View pointerEvents="box-none" style={s.fabWrap}>
      <Pressable
        onPress={() => {
          haptic.impact();
          router.push('/record');
        }}
        android_ripple={{ color: 'rgba(244,242,238,0.18)' }}
        accessibilityRole="button"
        accessibilityLabel="Start recording"
        accessibilityHint="Opens the recording screen. The badge announces the recording first."
        style={({ pressed }) => [s.fab, pressed && isIOS && { opacity: 0.88, transform: [{ scale: 0.98 }] }]}
      >
        <View style={s.fabDot} />
        <T variant="label" color={color.onAccent} style={{ fontSize: 16 }}>
          Record
        </T>
      </Pressable>
    </View>
  );
}


const s = StyleSheet.create({
  content: { paddingHorizontal: layout.screenPaddingX, paddingTop: space.sm, paddingBottom: 56 + space.xxxl + space.lg },
  fabWrap: { position: 'absolute', left: 0, right: 0, bottom: space.lg, alignItems: 'center' },
  fab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    height: 56,
    paddingLeft: space.xl,
    paddingRight: space.xxl,
    borderRadius: radius.pill,
    backgroundColor: color.accent,
    overflow: 'hidden',
    shadowColor: color.ink,
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  fabDot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: color.onAccent },
  viewSeg: { flexDirection: 'row', backgroundColor: color.chip, borderRadius: 10, padding: 2, marginBottom: space.lg },
  viewSegItem: { flex: 1, height: 36, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  viewSegOn: { backgroundColor: color.surface, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  attend: { backgroundColor: color.accent, borderRadius: radius.sheet, padding: space.lg, gap: space.xs, marginBottom: space.xl },
  attendTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  attendDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.onAccent },
  attendRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.sm },
  attendRecord: { flexDirection: 'row', alignItems: 'center', gap: space.sm, height: 40, paddingHorizontal: space.lg, borderRadius: radius.pill, backgroundColor: color.onAccent },
  attendRecDot: { width: 10, height: 10, borderRadius: 5, borderWidth: 2, borderColor: color.accent },
  attendOpen: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  focus: { backgroundColor: color.accent, borderRadius: radius.sheet, padding: space.lg, marginBottom: space.xl, gap: space.xs },
  focusHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingBottom: space.sm },
  focusRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
    paddingVertical: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(244,242,238,0.2)',
  },
  rankDot: { width: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(244,242,238,0.16)', alignItems: 'center', justifyContent: 'center' },
  rankNum: { fontFamily: font.display, fontSize: 13, lineHeight: 16, color: color.onAccent },
  sectionHeader: { marginLeft: space.xs, marginBottom: space.sm, textTransform: 'uppercase', fontSize: 12, letterSpacing: 0.4 },
  group: { backgroundColor: color.surface, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, borderColor: color.borderSubtle, overflow: 'hidden' },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: color.borderSubtle, marginLeft: 76 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md + 2 },
  tile: { width: 46, height: 50, borderRadius: 12, backgroundColor: 'rgba(31,59,92,0.08)', alignItems: 'center', justifyContent: 'center' },
  tileMonth: { fontFamily: font.bodyMedium, fontSize: 10, lineHeight: 12, letterSpacing: 0.6, color: color.accent },
  tileDay: { fontFamily: font.display, fontSize: 20, lineHeight: 24, color: color.accent },
  title: { fontFamily: font.bodyMedium, fontSize: 16 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
});
