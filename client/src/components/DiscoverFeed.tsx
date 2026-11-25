import { router } from 'expo-router';
import { CalendarCheck, ExternalLink, LocateFixed, MapPin, Radar, RefreshCw, Sparkles } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';

import { Flyer } from '@/components/Flyer';
import { Button, T } from '@/components/ui';
import { api } from '@/data/api';
import { timeRange } from '@/data/events';
import { currentCity } from '@/data/location';
import { useProfile } from '@/data/profile';
import { useStore } from '@/data/store';
import type { CityEvent, DiscoverFeed as Feed } from '@/data/types';
import { color, font, radius, space } from '@/theme';
import { haptic } from '@/theme/platform';

const DAY = 86_400_000;

const ago = (ms: number) => {
  const d = Math.floor((Date.now() - ms) / DAY);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
};

/**
 * Home → Discover: upcoming events in the user's city, found by the weekly scout agent before
 * the user searches for anything. "Plan to go" turns one into the user's event (with its brief).
 */
export function DiscoverFeed() {
  const { profile, update } = useProfile();
  const { refresh, showToast } = useStore();
  const [feed, setFeed] = useState<Feed | null>(null);
  const [filter, setFilter] = useState<'all' | 'you'>('all');
  const [planning, setPlanning] = useState<string | null>(null);
  const [now] = useState(() => Date.now());

  const load = useCallback(async () => {
    try {
      setFeed(await api.discover());
    } catch {
      setFeed((f) => f ?? { city: profile.city, scannedAt: null, scanning: false, events: [] });
    }
  }, [profile.city]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  // While the scout is searching, check back every few seconds.
  useEffect(() => {
    if (!feed?.scanning) return;
    const t = setInterval(() => void load(), 4000);
    return () => clearInterval(t);
  }, [feed?.scanning, load]);

  const plan = async (e: CityEvent) => {
    haptic.impact();
    setPlanning(e.id);
    try {
      const { id } = await api.planDiscovered(e.id);
      haptic.success();
      setFeed((f) => f && { ...f, events: f.events.map((x) => (x.id === e.id ? { ...x, plannedEventId: id } : x)) });
      void refresh();
      showToast({ message: 'Added to your events', action: { label: 'Open', onPress: () => router.push(`/event/${id}`) } });
    } catch {
      showToast({ message: 'Could not add it. Try again.' });
    } finally {
      setPlanning(null);
    }
  };

  const rescan = async () => {
    if (!feed?.city) return;
    haptic.tap();
    try {
      await api.refreshDiscover(feed.city);
      setFeed({ ...feed, scanning: true });
    } catch {
      showToast({ message: 'Searched less than an hour ago. Showing the latest results.' });
    }
  };

  if (!profile.city) return <SetCity onSet={(city) => update({ city })} />;
  if (!feed) return <ActivityIndicator style={{ marginTop: space.xxl }} color={color.accent} />;

  // Every event with a flyer first (big cards, by date), then the rest as compact rows.
  const forYou = feed.events.filter((e) => e.matches.length > 0);
  const shown = [...(filter === 'you' ? forYou : feed.events)].sort((a, b) => a.startsAt - b.startsAt);
  const featured = shown.filter((e) => e.imageUrl);
  const more = shown.filter((e) => !e.imageUrl);
  const soon = (e: CityEvent) => e.startsAt < now + 7 * DAY;

  return (
    <View>
      <View style={s.head}>
        <View style={s.headIcon}>
          <MapPin size={18} strokeWidth={1.75} color={color.accent} />
        </View>
        <View style={{ flex: 1 }}>
          <T variant="label">Upcoming in {feed.city}</T>
          <T variant="caption">
            {feed.scanning ? 'NetBadge is searching now…' : feed.scannedAt ? `Updated ${ago(feed.scannedAt)} · checked every week` : 'Not searched yet'}
          </T>
        </View>
        <Pressable onPress={() => void rescan()} disabled={feed.scanning} hitSlop={10} accessibilityRole="button" accessibilityLabel="Search again" style={s.iconBtn}>
          {feed.scanning ? <ActivityIndicator size="small" color={color.accent} /> : <RefreshCw size={18} strokeWidth={1.75} color={color.accent} />}
        </Pressable>
      </View>

      {feed.events.length === 0 ? (
        feed.scanning ? (
          <Scanning city={feed.city} />
        ) : (
          <View style={s.empty}>
            <T variant="heading">No upcoming events found</T>
            <T variant="meta" style={{ textAlign: 'center' }}>
              NetBadge checks {feed.city} again every week. You can also search by field or add an event yourself.
            </T>
            <Button kind="secondary" label="Search events" onPress={() => router.push(`/event/find?city=${encodeURIComponent(feed.city)}&auto=1` as never)} />
          </View>
        )
      ) : (
        <>
          {forYou.length ? (
            <View style={s.seg}>
              {(
                [
                  ['all', `All · ${feed.events.length}`],
                  ['you', `For you · ${forYou.length}`],
                ] as const
              ).map(([k, label]) => (
                <Pressable key={k} onPress={() => (haptic.tap(), setFilter(k))} style={[s.segItem, filter === k && s.segOn]} accessibilityRole="tab" accessibilityState={{ selected: filter === k }}>
                  <T variant="label" color={filter === k ? color.ink : color.secondary}>
                    {label}
                  </T>
                </Pressable>
              ))}
            </View>
          ) : null}
          {featured.map((e, i) => (
            <Animated.View key={e.id} entering={FadeInDown.delay(Math.min(i, 6) * 50).duration(260)}>
              <EventCard e={e} soon={soon(e)} busy={planning === e.id} onPlan={() => void plan(e)} />
            </Animated.View>
          ))}
          {more.length ? (
            <>
              <T variant="meta" style={s.sectionHeader}>
                More events
              </T>
              <View style={s.list}>
                {more.map((e, i) => (
                  <View key={e.id}>
                    {i > 0 ? <View style={s.sep} /> : null}
                    <CompactRow e={e} soon={soon(e)} busy={planning === e.id} onPlan={() => void plan(e)} />
                  </View>
                ))}
              </View>
            </>
          ) : null}
          <Pressable onPress={() => router.push(`/event/find?city=${encodeURIComponent(feed.city)}` as never)} style={s.moreRow} accessibilityRole="button">
            <T variant="label" color={color.accent}>
              Search by field or keyword
            </T>
          </Pressable>
        </>
      )}
    </View>
  );
}

/** Event without a flyer: one structured row, no empty image box. */
function CompactRow({ e, soon, busy, onPlan }: { e: CityEvent; soon: boolean; busy: boolean; onPlan: () => void }) {
  const d = new Date(e.startsAt);
  const planned = !!e.plannedEventId;
  return (
    <Pressable
      onPress={() => (planned ? router.push(`/event/${e.plannedEventId}`) : e.url ? void Linking.openURL(e.url) : undefined)}
      style={({ pressed }) => [s.row, pressed && { backgroundColor: color.chip }]}
      accessibilityRole="button"
      accessibilityLabel={`${e.title}, ${timeRange(e.startsAt, e.endsAt)}`}
    >
      <View style={[s.tile, soon && s.tileSoon]}>
        <T style={[s.tileMonth, soon && { color: color.onAccent }]}>{d.toLocaleDateString(undefined, { month: 'short' }).toUpperCase()}</T>
        <T style={[s.tileDay, soon && { color: color.onAccent }]}>{d.getDate()}</T>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="body" style={{ fontFamily: font.bodyMedium }} numberOfLines={2}>
          {e.title}
        </T>
        <T variant="caption" numberOfLines={1}>
          {[d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }), e.venue].filter(Boolean).join(' · ')}
        </T>
        {e.matches.length ? (
          <View style={s.inlineForYou}>
            <Sparkles size={11} strokeWidth={2} color={color.accent} />
            <T variant="caption" color={color.accent} style={{ fontFamily: font.bodyMedium }}>
              For you
            </T>
          </View>
        ) : null}
      </View>
      {planned ? (
        <CalendarCheck size={20} strokeWidth={1.75} color={color.accent} />
      ) : (
        <Pressable onPress={onPlan} disabled={busy} hitSlop={8} style={s.planSmall} accessibilityRole="button" accessibilityLabel={`Plan to go to ${e.title}`}>
          {busy ? <ActivityIndicator size="small" color={color.onAccent} /> : <T variant="label" color={color.onAccent}>Plan</T>}
        </Pressable>
      )}
    </Pressable>
  );
}

function EventCard({ e, soon, busy, onPlan }: { e: CityEvent; soon: boolean; busy: boolean; onPlan: () => void }) {
  const d = new Date(e.startsAt);
  const planned = !!e.plannedEventId;
  return (
    <View style={s.card}>
      <View>
        <Flyer uri={e.imageUrl} label={e.title} />
        <View style={[s.dateBadge, soon && s.dateBadgeSoon]}>
          <T style={s.dateMonth}>{d.toLocaleDateString(undefined, { weekday: 'short' }).toUpperCase()}</T>
          <T style={s.dateDay}>{d.getDate()}</T>
          <T style={s.dateMonth}>{d.toLocaleDateString(undefined, { month: 'short' }).toUpperCase()}</T>
        </View>
        {e.matches.length ? (
          <View style={s.forYou}>
            <Sparkles size={12} strokeWidth={2} color={color.onAccent} />
            <T variant="caption" color={color.onAccent} style={{ fontFamily: font.bodyMedium }}>
              For you
            </T>
          </View>
        ) : null}
      </View>
      <View style={s.body}>
        <T variant="heading" numberOfLines={2}>
          {e.title}
        </T>
        <T variant="caption">{timeRange(e.startsAt, e.endsAt)}</T>
        {e.venue ? (
          <T variant="caption" numberOfLines={1}>
            {e.venue}
          </T>
        ) : null}
        {e.theme ? (
          <T variant="body" numberOfLines={2}>
            {e.theme}
          </T>
        ) : null}
        {e.organizer || e.topics.length ? (
          <T variant="caption" numberOfLines={1}>
            {[e.organizer && `By ${e.organizer}`, e.topics.join(' · ')].filter(Boolean).join('  ·  ')}
          </T>
        ) : null}
        <View style={s.actions}>
          {planned ? (
            <Button
              kind="secondary"
              label="Planned · Open"
              icon={<CalendarCheck size={18} strokeWidth={1.75} color={color.ink} />}
              onPress={() => router.push(`/event/${e.plannedEventId}`)}
              style={{ flex: 1 }}
            />
          ) : (
            <Button label="Plan to go" onPress={onPlan} loading={busy} style={{ flex: 1 }} />
          )}
          {e.url ? (
            <Pressable onPress={() => void Linking.openURL(e.url)} style={s.openBtn} accessibilityRole="link" accessibilityLabel="Open the event page">
              <ExternalLink size={18} strokeWidth={1.75} color={color.ink} />
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

/** No city yet: one step, location or typed. */
function SetCity({ onSet }: { onSet: (city: string) => void }) {
  const [city, setCity] = useState('');
  const [locating, setLocating] = useState(false);
  const locate = async () => {
    setLocating(true);
    const r = await currentCity();
    setLocating(false);
    if (r) onSet(r.city);
  };
  return (
    <Animated.View entering={FadeIn} style={s.empty}>
      <View style={s.bigIcon}>
        <MapPin size={26} strokeWidth={1.75} color={color.accent} />
      </View>
      <T variant="heading">Where are you based?</T>
      <T variant="meta" style={{ textAlign: 'center' }}>
        Every week NetBadge finds startup and networking events in your city, so this list is ready before you look.
      </T>
      <Button label={locating ? 'Finding your city…' : 'Use my location'} icon={<LocateFixed size={18} strokeWidth={1.75} color={color.onAccent} />} onPress={() => void locate()} loading={locating} style={{ alignSelf: 'stretch' }} />
      <View style={s.cityInput}>
        <TextInput value={city} onChangeText={setCity} placeholder="Or type your city" placeholderTextColor={color.secondary} style={s.input} returnKeyType="done" onSubmitEditing={() => city.trim() && onSet(city.trim())} />
        <Pressable onPress={() => city.trim() && onSet(city.trim())} disabled={!city.trim()} hitSlop={8}>
          <T variant="label" color={city.trim() ? color.accent : color.secondary}>
            Save
          </T>
        </Pressable>
      </View>
    </Animated.View>
  );
}

function Scanning({ city }: { city: string }) {
  return (
    <Animated.View entering={FadeIn} style={s.empty}>
      <View style={s.radarWrap}>
        <Pulse delay={0} />
        <Pulse delay={700} />
        <Pulse delay={1400} />
        <View style={s.radarCore}>
          <Radar size={24} strokeWidth={1.75} color={color.onAccent} />
        </View>
      </View>
      <T variant="heading">Finding events in {city}</T>
      <T variant="meta" style={{ textAlign: 'center' }}>
        Checking Luma, Meetup, Eventbrite, incubators and LinkedIn. The first search takes about a minute; after that the list is kept fresh every week.
      </T>
    </Animated.View>
  );
}

function Pulse({ delay }: { delay: number }) {
  const v = useSharedValue(0);
  useEffect(() => {
    v.value = withDelay(delay, withRepeat(withTiming(1, { duration: 2100, easing: Easing.out(Easing.quad) }), -1, false));
  }, [v, delay]);
  const st = useAnimatedStyle(() => ({ transform: [{ scale: 0.4 + v.value * 1.3 }], opacity: 0.45 * (1 - v.value) }));
  return <Animated.View style={[s.pulse, st]} />;
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: color.surface, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, borderColor: color.borderSubtle, padding: space.md, marginBottom: space.lg },
  headIcon: { width: 36, height: 36, borderRadius: 10, backgroundColor: 'rgba(31,59,92,0.08)', alignItems: 'center', justifyContent: 'center' },
  iconBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  seg: { flexDirection: 'row', backgroundColor: color.chip, borderRadius: 10, padding: 2, marginBottom: space.sm },
  segItem: { flex: 1, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: color.surface, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  list: { backgroundColor: color.surface, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, borderColor: color.borderSubtle, overflow: 'hidden', marginBottom: space.lg },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: color.borderSubtle, marginLeft: 76 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  tile: { width: 46, height: 50, borderRadius: 12, backgroundColor: 'rgba(31,59,92,0.08)', alignItems: 'center', justifyContent: 'center' },
  tileSoon: { backgroundColor: color.accent },
  tileMonth: { fontFamily: font.bodyMedium, fontSize: 10, lineHeight: 12, letterSpacing: 0.6, color: color.accent },
  tileDay: { fontFamily: font.display, fontSize: 20, lineHeight: 24, color: color.accent },
  inlineForYou: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  planSmall: { height: 34, minWidth: 64, paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: color.accent, alignItems: 'center', justifyContent: 'center' },
  dateBadgeSoon: { borderWidth: 2, borderColor: color.accent },
  sectionHeader: { marginLeft: space.xs, marginTop: space.md, marginBottom: space.sm, textTransform: 'uppercase', fontSize: 12, letterSpacing: 0.4 },
  card: { backgroundColor: color.surface, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, borderColor: color.borderSubtle, overflow: 'hidden', marginBottom: space.lg },
  dateBadge: { position: 'absolute', top: space.md, left: space.md, backgroundColor: color.surface, borderRadius: 12, paddingHorizontal: space.sm, paddingVertical: 6, alignItems: 'center', minWidth: 50 },
  dateMonth: { fontFamily: font.bodyMedium, fontSize: 10, lineHeight: 12, letterSpacing: 0.5, color: color.accent },
  dateDay: { fontFamily: font.display, fontSize: 20, lineHeight: 24, color: color.ink },
  forYou: { position: 'absolute', top: space.md, right: space.md, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: color.accent, borderRadius: radius.pill, paddingHorizontal: space.sm, height: 26 },
  body: { padding: space.lg, gap: 6 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm },
  openBtn: { width: 52, height: 52, borderRadius: radius.pill, borderWidth: 1, borderColor: color.border, alignItems: 'center', justifyContent: 'center' },
  moreRow: { alignItems: 'center', paddingVertical: space.md, marginBottom: space.lg },
  empty: { alignItems: 'center', gap: space.md, padding: space.xl, backgroundColor: color.surface, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, borderColor: color.borderSubtle, marginBottom: space.xl },
  bigIcon: { width: 56, height: 56, borderRadius: 18, backgroundColor: 'rgba(31,59,92,0.08)', alignItems: 'center', justifyContent: 'center' },
  cityInput: { flexDirection: 'row', alignItems: 'center', gap: space.md, alignSelf: 'stretch', borderRadius: radius.pill, borderWidth: 1, borderColor: color.border, paddingHorizontal: space.lg, minHeight: 52 },
  input: { flex: 1, fontFamily: font.body, fontSize: 16, color: color.ink, paddingVertical: space.md },
  radarWrap: { width: 140, height: 140, alignItems: 'center', justifyContent: 'center' },
  pulse: { position: 'absolute', width: 140, height: 140, borderRadius: 70, borderWidth: 2, borderColor: color.accent },
  radarCore: { width: 54, height: 54, borderRadius: 27, backgroundColor: color.accent, alignItems: 'center', justifyContent: 'center' },
});

