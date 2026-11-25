import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  CalendarCheck,
  CalendarSearch,
  Check,
  ExternalLink,
  Lightbulb,
  ListChecks,
  MapPin,
  MessageSquareQuote,
  Mic,
  Send,
  Sparkles,
  Tags as TagsIcon,
  Target,
  Trash2,
  Users,
} from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { ConversationRow, RowGroup, RowSep } from '@/components/ConversationRow';
import { EmptyState } from '@/components/States';
import { Button, Card, ListGroup, ListRow, T, TimeChip } from '@/components/ui';
import { api } from '@/data/api';
import { isShownAsAgreed } from '@/data/consent';
import { eventTitle, isUpcoming, timeRange } from '@/data/events';
import { offset } from '@/data/format';
import { useStore } from '@/data/store';
import type { Agreed, EventDetail } from '@/data/types';
import { color, font, icon, layout, radius, space } from '@/theme';
import { confirmDestructive, haptic, isIOS } from '@/theme/platform';

/** One event: who to follow up with first (ranking agent), promises, the people met, brief and prep. */
export default function EventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { refresh, showToast } = useStore();
  const [e, setE] = useState<EventDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const [ranking, setRanking] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await api.getEvent(id);
      setE(d);
      if (d.rankingStale) {
        setRanking(true);
        try {
          const r = await api.rank(id);
          setE((x) => (x ? { ...x, ranking: r, rankingStale: false } : x));
          void refresh();
        } finally {
          setRanking(false);
        }
      }
    } catch (err) {
      if ((err as { status?: number }).status === 404) setMissing(true);
    }
  }, [id, refresh]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (missing) {
    return <EmptyState Icon={CalendarSearch} title="Event not found" body="It may have been deleted." action={{ label: 'Back to events', onPress: () => router.back() }} />;
  }
  if (!e) {
    return (
      <View style={s.loading}>
        <ActivityIndicator color={color.accent} />
      </View>
    );
  }

  const agreed = e.conversations.filter(isShownAsAgreed);
  const byId = new Map(agreed.map((c) => [c.id, c]));
  const promises = agreed.flatMap((c) => (c.contact?.promises ?? []).map((p, index) => ({ c, p, index })));
  const themes = [...new Set(agreed.flatMap((c) => c.tags))].slice(0, 6);
  const upcoming = isUpcoming(e) && e.conversations.length === 0;
  const findHref = `/event/find?eventId=${e.id}&at=${e.startsAt}`;

  const prep = async () => {
    setPreparing(true);
    try {
      const p = await api.prep(e.id);
      setE({ ...e, prep: p });
      haptic.success();
    } catch {
      showToast({ message: 'Could not prepare right now. Try again.' });
    } finally {
      setPreparing(false);
    }
  };

  const togglePromise = async (convId: string, index: number, done: boolean) => {
    haptic.tap();
    setE((x) =>
      x && {
        ...x,
        conversations: x.conversations.map((c) =>
          c.id === convId && isShownAsAgreed(c) && c.contact ? { ...c, contact: { ...c.contact, promises: c.contact.promises.map((p, k) => (k === index ? { ...p, done } : p)) } } : c,
        ),
      },
    );
    await api.setPromise(convId, index, done).catch(() => showToast({ message: 'Could not save. Try again.' }));
    void refresh();
  };

  const onDelete = async () => {
    const ok = await confirmDestructive({ title: 'Delete this event?', message: 'The conversations stay. Only the event and its brief are removed.', action: 'Delete' });
    if (!ok) return;
    await api.deleteEvent(e.id);
    await refresh();
    router.back();
  };

  return (
    <>
      <Stack.Screen options={{ title: '' }} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={s.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={color.accent}
          />
        }
      >
        <View style={s.head}>
          <T variant="title" accessibilityRole="header">
            {eventTitle(e)}
          </T>
          <T variant="meta">{timeRange(e.startsAt, e.endsAt)}</T>
          {e.venue || e.city ? (
            <View style={s.metaRow}>
              <MapPin size={14} strokeWidth={1.75} color={color.secondary} />
              <T variant="meta">{[e.venue, e.city].filter(Boolean).join(', ')}</T>
            </View>
          ) : null}
          {e.brief?.theme ? <T variant="body">{e.brief.theme}</T> : null}
        </View>

        <AttendCard e={e} onChange={(attending) => setE({ ...e, attending })} />

        {e.source === 'auto' || !e.title ? (
          <Card style={s.findCard}>
            <View style={s.rowCenter}>
              <CalendarSearch size={20} strokeWidth={1.75} color={color.ink} />
              <T variant="heading" style={{ flex: 1 }}>
                Which event was this?
              </T>
            </View>
            <T variant="meta">NetBadge checks your calendar for this time and searches the web, so you never type the details.</T>
            <Button label="Find the event" icon={<Sparkles size={16} strokeWidth={1.75} color={color.onAccent} />} onPress={() => router.push(findHref as never)} />
          </Card>
        ) : null}

        <ListGroup footer={e.goal ? undefined : 'Set your goal to rank the people you met.'}>
          <ListRow
            icon={<Target size={22} strokeWidth={icon.stroke} color={color.ink} />}
            title="Your goal"
            value={e.goal ?? 'Not set'}
            chevron
            onPress={() => router.push(`/event/${e.id}/goal?current=${encodeURIComponent(e.goal ?? '')}` as never)}
          />
        </ListGroup>

        {!upcoming && e.goal ? (
          <View style={{ marginBottom: space.xl }}>
            <T variant="meta" style={s.sectionHeader} accessibilityRole="header">
              Follow up first
            </T>
            <View style={s.group}>
              {ranking ? (
                <View style={s.pending}>
                  <ActivityIndicator color={color.accent} />
                  <T variant="meta" style={{ flex: 1 }}>
                    Ranking {agreed.length} {agreed.length === 1 ? 'person' : 'people'} against “{e.goal}”…
                  </T>
                </View>
              ) : e.ranking && e.ranking.ranked.length ? (
                e.ranking.ranked.map((r, n) => {
                  const c = byId.get(r.conversationId);
                  if (!c) return null;
                  return (
                    <View key={r.conversationId}>
                      {n > 0 ? <View style={s.sep} /> : null}
                      <RankRow n={n + 1} c={c} reason={r.reason} quote={r.quote} t={r.t} />
                    </View>
                  );
                })
              ) : (
                <View style={s.pending}>
                  <T variant="meta" style={{ flex: 1 }}>
                    Not enough to rank yet. Nobody said anything clearly linked to “{e.goal}”.
                  </T>
                </View>
              )}
            </View>
            {e.ranking && e.ranking.ranked.length && e.ranking.notEnough.length ? (
              <T variant="caption" style={s.footer}>
                {e.ranking.notEnough.length} not enough to rank. Every reason quotes what the person said; NetBadge never ranks on who someone is.
              </T>
            ) : null}
          </View>
        ) : null}

        {promises.length ? (
          <ListGroup header="Promises" footer="Found in what was said. Tick them off as you go.">
            {promises.map(({ c, p, index }) => (
              <Pressable
                key={`${c.id}-${index}`}
                onPress={() => void togglePromise(c.id, index, !p.done)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: p.done }}
                style={({ pressed }) => [s.promise, pressed && isIOS && { backgroundColor: color.chip }]}
              >
                <View style={[s.check, p.done && s.checkOn]}>{p.done ? <Check size={14} strokeWidth={2.5} color={color.onAccent} /> : null}</View>
                <View style={{ flex: 1, gap: 2 }}>
                  <T variant="body" style={p.done ? s.doneText : undefined}>
                    {p.text}
                  </T>
                  <T variant="caption">
                    {p.by === 'me' ? 'You promised' : `${c.contact?.name || c.title} promised`}
                    {p.due ? ` · ${p.due}` : ''}
                  </T>
                </View>
              </Pressable>
            ))}
          </ListGroup>
        ) : null}

        {e.conversations.length ? (
          <View style={{ marginBottom: space.xl }}>
            <T variant="meta" style={s.sectionHeader} accessibilityRole="header">
              People you met
            </T>
            <RowGroup>
              {e.conversations.map((c, i) => (
                <View key={c.id}>
                  {i > 0 ? <RowSep /> : null}
                  <ConversationRow c={c} />
                </View>
              ))}
            </RowGroup>
          </View>
        ) : null}

        {themes.length ? (
          <ListGroup header="Debrief">
            <ListRow icon={<TagsIcon size={22} strokeWidth={icon.stroke} color={color.ink} />} title="Themes you heard" subtitle={themes.join(' · ')} />
            <ListRow icon={<Users size={22} strokeWidth={icon.stroke} color={color.ink} />} title="Conversations" value={`${agreed.length} kept · ${e.conversations.length - agreed.length} not recorded`} />
          </ListGroup>
        ) : null}

        {e.brief && (e.brief.summary || e.brief.organizers.length || e.brief.sources.length) ? (
          <Animated.View entering={FadeIn}>
            <Card style={{ gap: space.md, marginBottom: space.xl }}>
              <T variant="heading">About this event</T>
              {e.brief.summary ? <T variant="body">{e.brief.summary}</T> : null}
              {e.brief.organizers.length ? <KV k="Organizers" v={e.brief.organizers.join(', ')} /> : null}
              {e.brief.speakers.length ? <KV k="Speakers" v={e.brief.speakers.join(', ')} /> : null}
              {e.brief.audience ? <KV k="Who attends" v={e.brief.audience} /> : null}
              {e.brief.sources.length ? (
                <View style={{ gap: space.xs }}>
                  <T variant="caption">Sources</T>
                  {e.brief.sources.map((src) => (
                    <Pressable key={src.url} onPress={() => void Linking.openURL(src.url)} style={s.source} accessibilityRole="link">
                      <ExternalLink size={14} strokeWidth={1.75} color={color.accent} />
                      <T variant="meta" color={color.accent} numberOfLines={1} style={{ flex: 1 }}>
                        {src.title || src.url}
                      </T>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </Card>
          </Animated.View>
        ) : null}

        {e.prep ? (
          <Card style={{ gap: space.md, marginBottom: space.xl }}>
            <View style={s.rowCenter}>
              <Lightbulb size={18} strokeWidth={1.75} color={color.ink} />
              <T variant="heading">Your prep</T>
            </View>
            <KV k="Introduce yourself" v={e.prep.pitch} />
            <Bullets k="Look for" items={e.prep.lookFor} />
            <Bullets k="Openers" items={e.prep.openers} />
            <Bullets k="Ask them" items={e.prep.questions} />
          </Card>
        ) : null}

        <ListGroup>
          {!e.prep ? (
            <ListRow
              icon={preparing ? <ActivityIndicator color={color.accent} /> : <Lightbulb size={22} strokeWidth={icon.stroke} color={color.ink} />}
              title="Prepare me for this event"
              subtitle="A pitch, who to look for, openers and questions for your goal"
              chevron
              onPress={() => void prep()}
            />
          ) : null}
          <ListRow icon={<MessageSquareQuote size={22} strokeWidth={icon.stroke} color={color.ink} />} title="Ask about this event" chevron onPress={() => router.push(`/ask?q=${encodeURIComponent(`What happened at ${eventTitle(e)}?`)}` as never)} />
          {e.source !== 'auto' && e.title ? (
            <ListRow icon={<CalendarSearch size={22} strokeWidth={icon.stroke} color={color.ink} />} title="Find the details again" chevron onPress={() => router.push(findHref as never)} />
          ) : null}
          {upcoming ? <ListRow icon={<Mic size={22} strokeWidth={icon.stroke} color={color.ink} />} title="Record at this event" chevron onPress={() => router.push('/record')} /> : null}
          <ListRow icon={<Trash2 size={22} strokeWidth={icon.stroke} color={color.ink} />} title="Delete event" onPress={() => void onDelete()} />
        </ListGroup>
      </ScrollView>
    </>
  );
}

const isPast = (e: { endsAt: number }) => e.endsAt < nowMs();
const nowMs = () => Date.now();

/** "I'm attending": while on, every conversation recorded (phone or badge) is grouped into this event. */
function AttendCard({ e, onChange }: { e: EventDetail; onChange: (attending: boolean) => void }) {
  const { refresh, showToast } = useStore();
  const [busy, setBusy] = useState(false);
  const toggle = async (on: boolean) => {
    setBusy(true);
    try {
      await api.attend(e.id, on);
      if (on) haptic.success();
      else haptic.tap();
      onChange(on);
      void refresh();
    } catch {
      showToast({ message: on ? 'Check-in opens on the day of the event.' : 'Could not leave. Try again.' });
    } finally {
      setBusy(false);
    }
  };
  if (e.attending) {
    return (
      <View style={s.attendOn} accessibilityLiveRegion="polite">
        <View style={s.rowCenter}>
          <View style={s.liveDot} />
          <T variant="label" color={color.onAccent} style={{ flex: 1 }}>
            You are attending
          </T>
        </View>
        <T variant="meta" color="rgba(244,242,238,0.85)">
          Every conversation you record now, on the phone or the badge, is saved to this event.
        </T>
        <View style={s.attendActions}>
          <Pressable onPress={() => router.push('/record')} style={s.attendPrimary} accessibilityRole="button">
            <Mic size={16} strokeWidth={1.75} color={color.accent} />
            <T variant="label" color={color.accent}>
              Record
            </T>
          </Pressable>
          <Pressable onPress={() => void toggle(false)} disabled={busy} style={s.attendGhost} accessibilityRole="button">
            {busy ? <ActivityIndicator size="small" color={color.onAccent} /> : <T variant="label" color={color.onAccent}>Leave event</T>}
          </Pressable>
        </View>
      </View>
    );
  }
  if (!e.canAttend) {
    return !isPast(e) ? (
      <View style={s.attendHint}>
        <CalendarCheck size={16} strokeWidth={1.75} color={color.secondary} />
        <T variant="caption" style={{ flex: 1 }}>
          On the day, tap “I’m attending” so every conversation is grouped here.
        </T>
      </View>
    ) : null;
  }
  return (
    <View style={{ marginBottom: space.xl, gap: space.xs }}>
      <Button label="I’m attending this event" icon={<CalendarCheck size={18} strokeWidth={1.75} color={color.onAccent} />} onPress={() => void toggle(true)} loading={busy} />
      <T variant="caption" style={{ textAlign: 'center' }}>
        Conversations you record are grouped here until you leave.
      </T>
    </View>
  );
}

function RankRow({ n, c, reason, quote, t }: { n: number; c: Agreed; reason: string; quote: string; t: number }) {
  const who = c.contact?.name || c.title;
  const sub = [c.contact?.role, c.contact?.company].filter(Boolean).join(' · ');
  return (
    <Pressable
      onPress={() => router.push(`/conversation/${c.id}`)}
      android_ripple={{ color: 'rgba(21,26,33,0.06)' }}
      accessibilityRole="button"
      accessibilityLabel={`${n}. ${who}. ${reason}`}
      style={({ pressed }) => [s.rank, pressed && isIOS && { backgroundColor: color.chip }]}
    >
      <View style={s.rankNum}>
        <T style={s.rankNumText}>{n}</T>
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <T variant="label">{who}</T>
        {sub ? <T variant="caption">{sub}</T> : null}
        <T variant="body">{reason}</T>
        <View style={s.quoteRow}>
          <T variant="meta" style={{ flex: 1 }} numberOfLines={2}>
            “{quote}”
          </T>
          <TimeChip label={offset(t)} onPress={() => router.push(`/conversation/${c.id}/transcript?t=${t}`)} />
        </View>
        <Pressable onPress={() => router.push(`/conversation/${c.id}/followup` as never)} style={s.draftBtn} accessibilityRole="button" accessibilityLabel={`Draft a follow-up to ${who}`}>
          <Send size={14} strokeWidth={1.75} color={color.accent} />
          <T variant="label" color={color.accent}>
            Draft follow-up
          </T>
        </Pressable>
      </View>
    </Pressable>
  );
}

const KV = ({ k, v }: { k: string; v: string }) => (
  <View style={{ gap: 2 }}>
    <T variant="caption">{k}</T>
    <T variant="body">{v}</T>
  </View>
);

const Bullets = ({ k, items }: { k: string; items: string[] }) =>
  items.length ? (
    <View style={{ gap: 4 }}>
      <T variant="caption">{k}</T>
      {items.map((x, i) => (
        <View key={`${i}-${x}`} style={s.bullet}>
          <ListChecks size={14} strokeWidth={1.75} color={color.secondary} style={{ marginTop: 4 }} />
          <T variant="body" style={{ flex: 1 }}>
            {x}
          </T>
        </View>
      ))}
    </View>
  ) : null;

const s = StyleSheet.create({
  content: { paddingHorizontal: layout.screenPaddingX, paddingBottom: space.xxxl },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  head: { gap: space.xs, marginTop: space.sm, marginBottom: space.xl },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  rowCenter: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  findCard: { gap: space.md, marginBottom: space.xl },
  sectionHeader: { marginLeft: space.xs, marginBottom: space.sm, textTransform: 'uppercase', fontSize: 12, letterSpacing: 0.4 },
  footer: { marginHorizontal: space.xs, marginTop: space.sm },
  group: { backgroundColor: color.surface, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, borderColor: color.borderSubtle, overflow: 'hidden' },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: color.borderSubtle, marginLeft: 56 },
  pending: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg },
  rank: { flexDirection: 'row', gap: space.md, padding: space.lg },
  rankNum: { width: 28, height: 28, borderRadius: 14, backgroundColor: color.accent, alignItems: 'center', justifyContent: 'center' },
  rankNumText: { fontFamily: font.display, fontSize: 14, lineHeight: 18, color: color.onAccent },
  quoteRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  draftBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 6 },
  promise: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  check: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: color.border, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  checkOn: { backgroundColor: color.accent, borderColor: color.accent },
  doneText: { textDecorationLine: 'line-through', color: color.secondary },
  source: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 2 },
  attendOn: { backgroundColor: color.accent, borderRadius: radius.card, padding: space.lg, gap: space.sm, marginBottom: space.xl },
  liveDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: color.onAccent },
  attendActions: { flexDirection: 'row', gap: space.sm, marginTop: space.xs },
  attendPrimary: { flex: 1, height: 44, borderRadius: radius.pill, backgroundColor: color.onAccent, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  attendGhost: { flex: 1, height: 44, borderRadius: radius.pill, borderWidth: 1, borderColor: 'rgba(244,242,238,0.5)', alignItems: 'center', justifyContent: 'center' },
  attendHint: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.xl, paddingHorizontal: space.xs },
  bullet: { flexDirection: 'row', gap: space.sm },
});
