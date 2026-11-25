import { router, Stack } from 'expo-router';
import { ArrowUpRight, CircleSlash, MessageSquare, SearchX, Trash2 } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';

import { EmptyState, ErrorState, ListSkeleton, OfflineBanner } from '@/components/States';
import { Pill, T } from '@/components/ui';
import { isShownAsAgreed, notRecordedReason } from '@/data/consent';
import { clock, dayLabel, minutes, offset } from '@/data/format';
import { matchesFor, useProfile } from '@/data/profile';
import { useStore } from '@/data/store';
import type { Agreed, Conversation } from '@/data/types';
import { color, font, layout, radius, space } from '@/theme';
import { haptic, isIOS } from '@/theme/platform';

const RIPPLE = { color: 'rgba(21,26,33,0.06)' } as const;

/** Home (FR18): summaries newest first, grouped by day. Search, pull to refresh, swipe to delete. */
export default function Conversations() {
  const { conversations, refresh, status, load, online } = useStore();
  const { profile } = useProfile();
  const [query, setQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        isShownAsAgreed(c) &&
        [c.title, ...c.tags, ...(c.summary.kind === 'points' ? [...c.summary.who, ...c.summary.discussed, ...c.summary.followUp].map((p) => p.text) : [])]
          .join(' ')
          .toLowerCase()
          .includes(q),
    );
  }, [conversations, query]);

  const sections = useMemo(() => {
    const groups = new Map<string, Conversation[]>();
    for (const c of filtered) {
      const k = dayLabel(c.startedAt);
      groups.set(k, [...(groups.get(k) ?? []), c]);
    }
    return [...groups];
  }, [filtered]);

  // Follow-ups from conversations that touch the user's industries / goals / topics.
  const followUps = useMemo(() => {
    if (query) return [];
    return conversations
      .filter((c): c is Agreed => isShownAsAgreed(c) && c.summary.kind === 'points')
      .flatMap((c) => {
        const m = matchesFor(profile, c.tags);
        return m.length && c.summary.kind === 'points'
          ? c.summary.followUp.map((p) => ({ c, p, match: m[0] }))
          : [];
      })
      .slice(0, 3);
  }, [conversations, profile, query]);

  const onRefresh = async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
    haptic.tap();
  };

  return (
    <>
      <Stack.Screen
        options={{
          headerSearchBarOptions: {
            placeholder: 'Search people, topics, follow-ups',
            hideWhenScrolling: true,
            tintColor: color.accent,
            onChangeText: (e) => setQuery(e.nativeEvent.text),
            onCancelButtonPress: () => setQuery(''),
          },
        }}
      />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={s.content}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={color.accent} colors={[color.accent]} />}
      >
        <OfflineBanner visible={!online}>You are offline. New recordings wait on the phone and upload later.</OfflineBanner>

        {status === 'loading' && conversations.length === 0 ? <ListSkeleton /> : null}
        {status === 'unconfigured' ? (
          <ErrorState title="Server not set" body="Set EXPO_PUBLIC_API_URL in client/.env to the NetBadge server address, then restart the app." onRetry={load} />
        ) : null}
        {status === 'error' && conversations.length === 0 ? (
          <ErrorState body="We could not load your conversations. They are safe; check your connection." onRetry={load} />
        ) : null}

        {status === 'ready' && followUps.length ? (
          <View style={s.followCard}>
            <View style={s.followHead}>
              <T variant="label" color={color.onAccent}>
                Follow-ups for you
              </T>
              <T variant="caption" color="rgba(244,242,238,0.7)">
                Matches your goals
              </T>
            </View>
            {followUps.map(({ c, p, match }, n) => (
              <Pressable
                key={`${c.id}-${p.t}`}
                onPress={() => router.push(`/conversation/${c.id}`)}
                android_ripple={{ color: 'rgba(244,242,238,0.12)' }}
                accessibilityRole="button"
                accessibilityLabel={`${p.text}. From ${c.title}. Matches ${match}`}
                style={({ pressed }) => [s.followRow, n > 0 && s.followDivider, pressed && isIOS && { opacity: 0.7 }]}
              >
                <View style={{ flex: 1, gap: 4 }}>
                  <T variant="body" color={color.onAccent}>
                    {p.text}
                  </T>
                  <T variant="caption" color="rgba(244,242,238,0.7)">
                    {c.title} · {match} · {offset(p.t)}
                  </T>
                </View>
                <ArrowUpRight size={18} strokeWidth={1.75} color={color.onAccent} />
              </Pressable>
            ))}
          </View>
        ) : null}

        {status !== 'ready' && conversations.length === 0 ? null : sections.length === 0 ? (
          <Empty query={query} />
        ) : (
          sections.map(([title, items]) => (
            <Animated.View key={title} layout={LinearTransition.duration(220)} style={{ marginBottom: space.xl }}>
              <T variant="meta" style={s.sectionHeader} accessibilityRole="header">
                {title}
              </T>
              <View style={s.group}>
                {items.map((c, i) => (
                  <Animated.View key={c.id} entering={FadeIn.duration(200)} exiting={FadeOut.duration(160)} layout={LinearTransition.duration(220)}>
                    {i > 0 ? <View style={s.sep} /> : null}
                    <Row c={c} />
                  </Animated.View>
                ))}
              </View>
            </Animated.View>
          ))
        )}
        {sections.length ? (
          <T variant="caption" style={s.hint}>
            Swipe left on a conversation to delete it.
          </T>
        ) : null}
      </ScrollView>
      <RecordButton />
    </>
  );
}

/** Primary action. Extended FAB on Android, floating pill on iOS: thumb-reachable, labelled. */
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

function Row({ c }: { c: Conversation }) {
  const { remove } = useStore();
  const { profile } = useProfile();
  const agreed = isShownAsAgreed(c);

  const content = agreed ? (
    <Pressable
      onPress={() => router.push(`/conversation/${c.id}`)}
      android_ripple={RIPPLE}
      accessibilityRole="button"
      accessibilityLabel={`${c.title}, ${clock(c.startedAt)}`}
      style={({ pressed }) => [s.row, pressed && isIOS && { backgroundColor: color.chip }]}
    >
      <Monogram text={c.title} />
      <View style={s.main}>
        <View style={s.titleRow}>
          <T variant="body" style={s.title} numberOfLines={1}>
            {c.title}
          </T>
          <T variant="caption" style={s.time}>
            {clock(c.startedAt)}
          </T>
        </View>
        <T variant="meta" numberOfLines={1}>
          {c.summary.kind === 'insufficient'
            ? 'Not enough to summarise'
            : c.summary.discussed[0]?.text ?? c.summary.who[0]?.text ?? minutes(c.durationSec)}
        </T>
        <Tags c={c} matches={matchesFor(profile, c.tags)} />
      </View>
    </Pressable>
  ) : (
    // FR9: time and reason only. Nothing to open.
    <View style={s.row} accessible accessibilityLabel={`Not recorded, ${clock(c.startedAt)}, ${notRecordedReason(c)}`}>
      <View style={[s.tile, { backgroundColor: color.chip }]}>
        <CircleSlash size={20} strokeWidth={1.75} color={color.slate} />
      </View>
      <View style={s.main}>
        <View style={s.titleRow}>
          <T variant="body" style={[s.title, { color: color.secondary }]}>
            Not recorded
          </T>
          <T variant="caption" style={s.time}>
            {clock(c.startedAt)}
          </T>
        </View>
        <T variant="meta">{notRecordedReason(c)}</T>
      </View>
    </View>
  );

  return (
    <ReanimatedSwipeable
      friction={1.6}
      rightThreshold={56}
      overshootRight={false}
      renderRightActions={(_p, _t, methods) => (
        <Pressable
          onPress={() => {
            haptic.impact();
            methods.close();
            remove(c.id);
          }}
          accessibilityRole="button"
          accessibilityLabel="Delete conversation"
          style={s.swipeAction}
        >
          <Trash2 size={20} strokeWidth={1.75} color={color.onAccent} />
          <T variant="caption" color={color.onAccent} style={{ fontFamily: font.bodyMedium }}>
            Delete
          </T>
        </Pressable>
      )}
    >
      <View style={{ backgroundColor: color.surface }}>{content}</View>
    </ReanimatedSwipeable>
  );
}

function Tags({ c, matches }: { c: Agreed; matches: string[] }) {
  if (!c.tags.length) return null;
  const ordered = [...matches, ...c.tags.filter((t) => !matches.includes(t))].slice(0, 3);
  return (
    <View style={s.tags}>
      {ordered.map((t) => (
        <Pill key={t} label={t} strong={matches.includes(t)} />
      ))}
    </View>
  );
}

function Monogram({ text }: { text: string }) {
  const letters = text
    .split(/[\s,]+/)
    .filter((w) => /^[A-Za-z]/.test(w))
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
  return (
    <View style={s.tile}>
      <T style={s.tileText}>{letters || '·'}</T>
    </View>
  );
}

function Empty({ query }: { query: string }) {
  return query ? (
    <EmptyState Icon={SearchX} title="No results" body={`Nothing matches “${query}”. Try a name, topic or follow-up.`} />
  ) : (
    <EmptyState
      Icon={MessageSquare}
      title="No conversations yet"
      body="Press the badge button, or tap Record. Only conversations everyone agreed to appear here."
      action={{ label: 'Start a recording', onPress: () => router.push('/record') }}
    />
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
  followCard: { backgroundColor: color.accent, borderRadius: radius.sheet, padding: space.lg, marginBottom: space.xl, gap: space.xs },
  followHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: space.xs },
  followRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md },
  followDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(244,242,238,0.2)' },
  sectionHeader: { marginLeft: space.xs, marginBottom: space.sm, textTransform: 'uppercase', fontSize: 12, letterSpacing: 0.4 },
  group: {
    backgroundColor: color.surface,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.borderSubtle,
    overflow: 'hidden',
  },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: color.borderSubtle, marginLeft: 72 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md + 2 },
  tile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(31,59,92,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileText: { fontFamily: font.display, fontSize: 15, lineHeight: 18, color: color.accent, letterSpacing: 0.3 },
  main: { flex: 1, gap: 3 },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  title: { flex: 1, fontFamily: font.bodyMedium, fontSize: 16 },
  time: { fontVariant: ['tabular-nums'] },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  swipeAction: { width: 84, backgroundColor: color.ink, alignItems: 'center', justifyContent: 'center', gap: 4 },
  hint: { textAlign: 'center', marginTop: -space.sm },
});
