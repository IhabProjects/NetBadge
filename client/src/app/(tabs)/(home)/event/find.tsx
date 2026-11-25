import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import {
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Link2,
  LocateFixed,
  MapPin,
  Plus,
  Radar,
  Search,
  Shapes,
  Sparkles,
  Target,
  Type,
  X,
} from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, LinearTransition, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';

import { DateTimeSheet, nextEvening, rangeLabel, type Range } from '@/components/DateTimeSheet';
import { GOAL_OPTIONS, INDUSTRY_OPTIONS, OptionList, TileGrid } from '@/components/Options';
import { Button, Card, ListGroup, ListRow, T } from '@/components/ui';
import { api, type NewEvent } from '@/data/api';
import { calendarAllowed, calendarEntries, type CalEntry } from '@/data/calendar';
import { timeRange } from '@/data/events';
import { currentCity } from '@/data/location';
import { useStore } from '@/data/store';
import type { DiscoveredEvent, DiscoverLane, EventCandidate } from '@/data/types';
import { color, font, icon, layout, radius, space } from '@/theme';
import { haptic, isIOS } from '@/theme/platform';

const H = 3600_000;
const DAY = 24 * H;
const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;

type Tab = 'discover' | 'calendar' | 'add';
type When = 'today' | 'week' | 'month';

/**
 * Find or add an event, three ways:
 * - Discover: events near you (location or city), by field and keyword, with their flyers.
 * - Calendar: an entry from the phone calendar, enriched by the web agent.
 * - Add my own: name, date and time (custom calendar sheet), place, link, goal.
 * When opened for a recording (eventId + at), every result fills that event instead of creating one.
 */
export default function FindEvent() {
  const { eventId, at: atParam, city: cityParam, auto } = useLocalSearchParams<{ eventId?: string; at?: string; city?: string; auto?: string }>();
  const matching = !!eventId;
  const [at] = useState(() => Number(atParam) || Date.now());
  const { refresh, showToast } = useStore();
  const [tab, setTab] = useState<Tab>('discover');
  const [saving, setSaving] = useState<string | null>(null);

  const save = async (key: string, body: NewEvent) => {
    setSaving(key);
    try {
      const id = eventId ? (await api.updateEvent(eventId, body)).id : (await api.createEvent(body)).id;
      haptic.success();
      await refresh();
      router.dismissTo(`/event/${id}` as never);
    } catch {
      showToast({ message: 'Could not save the event. Try again.' });
      setSaving(null);
    }
  };

  const fromCandidate = (c: EventCandidate, source: 'web' | 'calendar', calendarId?: string): NewEvent => ({
    title: c.title,
    startsAt: c.startsAt,
    endsAt: c.endsAt,
    venue: c.venue || undefined,
    city: c.city || undefined,
    url: c.url || undefined,
    source,
    calendarId,
    goal: c.suggestedGoal || undefined,
    brief: c.brief,
  });

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      {matching ? (
        <T variant="meta" style={{ marginBottom: space.md }}>
          You recorded on {new Date(at).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })} around{' '}
          {new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}. Which event was it?
        </T>
      ) : null}

      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { key: 'discover', label: 'Discover' },
          { key: 'calendar', label: 'Calendar' },
          { key: 'add', label: matching ? 'Name it' : 'Add my own' },
        ]}
      />

      <View style={{ height: space.lg }} />
      {tab === 'discover' ? (
        <Discover matching={matching} at={at} initialCity={cityParam ?? ''} autoStart={auto === '1' && !!cityParam} saving={saving} onPick={(e, k) => void save(k, fromCandidate(e, 'web'))} />
      ) : tab === 'calendar' ? (
        <FromCalendar matching={matching} at={at} saving={saving} onPick={(c, k, calId) => void save(k, fromCandidate(c, c.brief.sources.length ? 'web' : 'calendar', calId))} />
      ) : (
        <AddOwn at={matching ? at : null} saving={saving === 'own'} onSave={(b) => void save('own', b)} />
      )}
    </ScrollView>
  );
}

// ---------------------------------------------------------------- Discover

function Discover({ matching, at, initialCity, autoStart, saving, onPick }: { matching: boolean; at: number; initialCity: string; autoStart: boolean; saving: string | null; onPick: (e: DiscoveredEvent, key: string) => void }) {
  const { showToast } = useStore();
  const [city, setCity] = useState(initialCity);
  const [located, setLocated] = useState(false);
  const [locating, setLocating] = useState(false);
  const [when, setWhen] = useState<When>('week');
  const [fields, setFields] = useState<string[]>([]);
  const [keywords, setKeywords] = useState('');
  const [showFields, setShowFields] = useState(false);
  // Progressive search: results stream in lane by lane; "Show more" runs another page.
  const [searching, setSearching] = useState(false);
  const [events, setEvents] = useState<DiscoveredEvent[]>([]);
  const [lanes, setLanes] = useState<DiscoverLane[]>([]);
  const [done, setDone] = useState(false);
  const [page, setPage] = useState(1);
  const run = useRef(0);

  useEffect(() => () => void (run.current += 1), []);

  const locate = async () => {
    haptic.tap();
    setLocating(true);
    const r = await currentCity();
    setLocating(false);
    if (!r) return showToast({ message: 'Location is off. Type your city instead.' });
    setCity(r.city);
    setLocated(true);
  };

  const windowFor = (): { from: number; to: number } => {
    if (matching) return { from: at - 12 * H, to: at + 12 * H };
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const from = start.getTime();
    return { from, to: from + (when === 'today' ? 1 : when === 'week' ? 7 : 31) * DAY };
  };

  const search = async (nextPage: number, keep: DiscoveredEvent[]) => {
    haptic.tap();
    const my = ++run.current;
    setSearching(true);
    setDone(false);
    setPage(nextPage);
    setEvents(keep);
    setLanes([]);
    try {
      const exclude = keep.flatMap((e) => [e.title, e.url].filter(Boolean));
      const { job } = await api.startDiscover({ city: city.trim(), ...windowFor(), fields, keywords: keywords.trim(), tz: TZ, page: nextPage, exclude });
      let shown = keep.length;
      while (run.current === my) {
        await new Promise((r) => setTimeout(r, 1200));
        if (run.current !== my) return;
        const j = await api.discoverJob(job).catch(() => null);
        if (!j) continue;
        if (j.events.length + keep.length > shown) {
          shown = j.events.length + keep.length;
          haptic.tap();
        }
        // Flyers first within each page, then by date.
        setEvents([...keep, ...[...j.events].sort((a, b) => Number(!!b.imageUrl) - Number(!!a.imageUrl) || a.startsAt - b.startsAt)]);
        setLanes(j.lanes);
        if (j.done) {
          setDone(true);
          if (j.events.length) haptic.success();
          return;
        }
      }
    } catch {
      if (run.current === my) {
        showToast({ message: 'Could not search right now. Check your connection.' });
        setSearching(false);
      }
    }
  };

  const edit = () => {
    run.current += 1;
    setSearching(false);
  };

  useEffect(() => {
    if (autoStart) void Promise.resolve().then(() => search(1, []));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (searching) {
    const summary = [city.trim(), matching ? new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : when === 'today' ? 'Today' : when === 'week' ? 'This week' : 'This month', fields.join(', '), keywords.trim()]
      .filter(Boolean)
      .join(' · ');
    return (
      <>
        <View style={[s.box, s.summaryRow]}>
          <Search size={16} strokeWidth={1.75} color={color.secondary} />
          <T variant="meta" numberOfLines={1} style={{ flex: 1 }}>
            {summary}
          </T>
          <Pressable onPress={edit} hitSlop={10} accessibilityRole="button" accessibilityLabel="Edit the search">
            <T variant="label" color={color.accent}>
              Edit
            </T>
          </Pressable>
        </View>

        {!done ? <Searching city={city.trim()} lanes={lanes} found={events.length} compact={events.length > 0} /> : null}

        {done && events.length === 0 ? (
          <Card style={{ gap: space.xs, marginTop: space.lg }}>
            <T variant="heading">No events found</T>
            <T variant="meta">Try a wider time window, fewer fields or another keyword. You can also add it yourself.</T>
          </Card>
        ) : null}

        {events.length ? (
          <T variant="meta" style={s.groupHeader}>
            {done ? `${events.length} event${events.length > 1 ? 's' : ''} found` : `${events.length} found so far`}
          </T>
        ) : null}
        {events.map((e, i) => (
          <Animated.View key={`${e.url || e.title}-${i}`} entering={FadeInDown.duration(320)} layout={LinearTransition.duration(220)}>
            <EventResult e={e} matching={matching} saving={saving === `d${i}`} disabled={saving !== null} onPick={() => onPick(e, `d${i}`)} />
          </Animated.View>
        ))}

        {done && events.length > 0 && page < 5 ? (
          <Button kind="secondary" label="Show more events" icon={<Plus size={16} strokeWidth={1.75} color={color.ink} />} onPress={() => void search(page + 1, events)} style={{ marginBottom: space.xl }} />
        ) : null}
        {done && events.length > 0 && page >= 5 ? (
          <T variant="caption" style={{ textAlign: 'center', marginBottom: space.xl }}>
            That is everything NetBadge could find.
          </T>
        ) : null}
      </>
    );
  }

  return (
    <>
      <T variant="meta" style={s.groupHeader}>
        Where
      </T>
      <View style={s.box}>
        <Pressable onPress={() => void locate()} style={({ pressed }) => [s.field, pressed && isIOS && { backgroundColor: color.chip }]} accessibilityRole="button">
          {locating ? <ActivityIndicator size="small" color={color.accent} /> : <LocateFixed size={18} strokeWidth={1.75} color={color.accent} />}
          <T variant="body" color={color.accent} style={{ flex: 1 }}>
            {located ? `Near me · ${city}` : 'Use my location'}
          </T>
          {located ? <Check size={18} strokeWidth={2} color={color.accent} /> : null}
        </Pressable>
        <View style={s.sep} />
        <Field
          icon={<MapPin size={18} strokeWidth={1.75} color={color.secondary} />}
          value={city}
          onChangeText={(t) => {
            setCity(t);
            setLocated(false);
          }}
          placeholder="Or type a city, e.g. Casablanca"
          autoCapitalize="words"
        />
      </View>

      {!matching ? (
        <>
          <T variant="meta" style={s.groupHeader}>
            When
          </T>
          <Segmented
            value={when}
            onChange={setWhen}
            options={[
              { key: 'today', label: 'Today' },
              { key: 'week', label: 'This week' },
              { key: 'month', label: 'This month' },
            ]}
          />
        </>
      ) : null}

      <T variant="meta" style={s.groupHeader}>
        Narrow it down (optional)
      </T>
      <View style={s.box}>
        <Pressable
          onPress={() => {
            haptic.tap();
            setShowFields((x) => !x);
          }}
          style={({ pressed }) => [s.field, pressed && isIOS && { backgroundColor: color.chip }]}
          accessibilityRole="button"
          accessibilityState={{ expanded: showFields }}
        >
          <Shapes size={18} strokeWidth={1.75} color={color.secondary} />
          <T variant="body" style={{ flex: 1 }}>
            Field
          </T>
          <T variant="meta" numberOfLines={1} style={{ maxWidth: '55%' }}>
            {fields.length ? fields.join(', ') : 'Any'}
          </T>
          {showFields ? <ChevronUp size={18} strokeWidth={1.5} color={color.slate} /> : <ChevronDown size={18} strokeWidth={1.5} color={color.slate} />}
        </Pressable>
        <View style={s.sep} />
        <Field icon={<Search size={18} strokeWidth={1.75} color={color.secondary} />} value={keywords} onChangeText={setKeywords} placeholder="Keyword, e.g. demo day, AI, pitch night" />
      </View>
      {showFields ? (
        <Animated.View entering={FadeIn.duration(180)} style={{ marginTop: space.md }}>
          <TileGrid options={INDUSTRY_OPTIONS} value={fields} max={3} onChange={setFields} compact />
        </Animated.View>
      ) : null}


      <Button
        label="Find events"
        icon={<Sparkles size={16} strokeWidth={1.75} color={color.onAccent} />}
        disabled={!city.trim()}
        onPress={() => void search(1, [])}
        style={{ marginTop: space.lg, marginBottom: space.xl }}
      />
    </>
  );
}

const TIPS = ['Checking Luma and Meetup…', 'Reading Eventbrite listings…', 'Looking at incubators and universities…', 'Scanning LinkedIn events…', 'Fetching flyers…', 'Checking the dates…'];

/** Waiting state: radar pulse, rotating tips, one row per search lane. Shrinks once results arrive. */
function Searching({ city, lanes, found, compact }: { city: string; lanes: DiscoverLane[]; found: number; compact: boolean }) {
  const [tip, setTip] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTip((x) => (x + 1) % TIPS.length), 2400);
    return () => clearInterval(t);
  }, []);
  const doneCount = lanes.filter((l) => l.status !== 'searching').length;
  return (
    <Animated.View entering={FadeIn} style={[s.searching, compact && s.searchingCompact]} accessibilityLiveRegion="polite">
      {!compact ? (
        <View style={s.radarWrap}>
          <Pulse delay={0} />
          <Pulse delay={700} />
          <Pulse delay={1400} />
          <View style={s.radarCore}>
            <Radar size={26} strokeWidth={1.75} color={color.onAccent} />
          </View>
        </View>
      ) : null}
      <View style={{ alignItems: compact ? 'flex-start' : 'center', gap: 4, alignSelf: 'stretch' }}>
        <T variant={compact ? 'label' : 'heading'}>{found ? `Still searching ${city}…` : `Searching ${city}`}</T>
        <Animated.View key={tip} entering={FadeIn.duration(300)}>
          <T variant="meta">{TIPS[tip]}</T>
        </Animated.View>
      </View>
      <View style={s.track}>
        <Animated.View style={[s.fill, { width: `${Math.max(8, (doneCount / Math.max(1, lanes.length || 4)) * 100)}%` }]} />
      </View>
      <View style={s.lanes}>
        {(lanes.length ? lanes : TIPS.slice(0, 4).map((_, i) => ({ id: String(i), label: ['Luma & Meetup', 'Eventbrite & ticketing', 'Incubators & universities', 'LinkedIn & organizers'][i]!, status: 'searching' as const, found: 0 }))).map((l) => (
          <View key={l.id} style={s.lane}>
            {l.status === 'searching' ? (
              <ActivityIndicator size="small" color={color.accent} />
            ) : l.status === 'done' ? (
              <Check size={16} strokeWidth={2.25} color={color.accent} />
            ) : (
              <X size={16} strokeWidth={2} color={color.secondary} />
            )}
            <T variant="meta" style={{ flex: 1 }} color={l.status === 'searching' ? color.ink : color.secondary}>
              {l.label}
            </T>
            <T variant="caption">{l.status === 'searching' ? '' : l.status === 'failed' ? 'unavailable' : `${l.found} found`}</T>
          </View>
        ))}
      </View>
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

function EventResult({ e, matching, saving, disabled, onPick }: { e: DiscoveredEvent; matching: boolean; saving: boolean; disabled: boolean; onPick: () => void }) {
  return (
    <View style={s.result}>
      {e.imageUrl ? (
        <Image source={{ uri: e.imageUrl }} style={s.flyer} contentFit="cover" transition={200} accessibilityLabel={`Flyer for ${e.title}`} />
      ) : (
        <View style={[s.flyer, s.flyerEmpty]}>
          <CalendarDays size={28} strokeWidth={1.5} color={color.accent} />
        </View>
      )}
      <View style={s.resultBody}>
        <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
          <View style={{ flex: 1, gap: 2 }}>
            <T variant="heading">{e.title}</T>
            <T variant="caption">{timeRange(e.startsAt, e.endsAt)}</T>
            {e.venue || e.city ? <T variant="caption">{[e.venue, e.city].filter(Boolean).join(', ')}</T> : null}
          </View>
          {e.confidence !== 'high' ? (
            <View style={s.conf}>
              <T variant="caption">{e.confidence === 'medium' ? 'Likely' : 'Unconfirmed'}</T>
            </View>
          ) : null}
        </View>
        {e.brief.theme ? <T variant="body">{e.brief.theme}</T> : null}
        {e.organizer ? <T variant="caption">By {e.organizer}</T> : null}
        {e.brief.topics.length ? <T variant="caption">{e.brief.topics.join(' · ')}</T> : null}
        <View style={s.resultActions}>
          <Button label={matching ? 'This is the event' : 'Add to my events'} onPress={onPick} loading={saving} disabled={disabled} style={{ flex: 1 }} />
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

// ---------------------------------------------------------------- Calendar

function FromCalendar({ matching, at, saving, onPick }: { matching: boolean; at: number; saving: string | null; onPick: (c: EventCandidate, key: string, calendarId: string) => void }) {
  const { showToast } = useStore();
  const [cal, setCal] = useState<'unknown' | 'denied' | 'ready'>('unknown');
  const [entries, setEntries] = useState<CalEntry[]>([]);
  const [picked, setPicked] = useState<CalEntry | null>(null);
  const [busy, setBusy] = useState(false);
  const [candidates, setCandidates] = useState<EventCandidate[] | null>(null);

  const load = async (ask: boolean) => {
    const ok = await calendarAllowed(ask).catch(() => false);
    if (!ok) return setCal(ask ? 'denied' : 'unknown');
    const near = matching ? at : Date.now();
    setEntries(await calendarEntries(matching ? at - 8 * H : Date.now() - H, matching ? at + 8 * H : Date.now() + 30 * DAY, near).catch(() => []));
    setCal('ready');
  };

  useEffect(() => {
    void calendarAllowed(false)
      .then((ok) => (ok ? load(false) : undefined))
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const enrich = async (e: CalEntry) => {
    haptic.tap();
    setPicked(e);
    setBusy(true);
    setCandidates(null);
    try {
      const r = await api.findEvent({ at: e.startsAt, tz: TZ, calendar: { title: e.title, startsAt: e.startsAt, endsAt: e.endsAt, location: e.location || undefined } });
      setCandidates(r.candidates);
    } catch {
      showToast({ message: 'Could not search right now. Check your connection.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <ListGroup footer={cal === 'ready' ? 'Your calendar is read on the phone. Only the entry you pick is sent, to look up its details.' : undefined}>
        {cal !== 'ready' ? (
          <ListRow
            icon={<CalendarDays size={22} strokeWidth={icon.stroke} color={color.ink} />}
            title={cal === 'denied' ? 'Calendar access is off' : 'Use my calendar'}
            subtitle={cal === 'denied' ? 'Allow it in Settings, or use Discover' : matching ? 'See what you had planned at that time' : 'See your next 30 days'}
            chevron={cal !== 'denied'}
            onPress={cal === 'denied' ? () => void Linking.openSettings() : () => void load(true)}
          />
        ) : entries.length === 0 ? (
          <ListRow icon={<CalendarDays size={22} strokeWidth={icon.stroke} color={color.ink} />} title={matching ? 'Nothing in your calendar then' : 'No upcoming entries'} subtitle="Try Discover, or add it yourself" />
        ) : (
          entries.map((e) => (
            <Pressable key={e.id} onPress={() => void enrich(e)} style={({ pressed }) => [s.entry, pressed && isIOS && { backgroundColor: color.chip }]} accessibilityRole="button">
              <View style={[s.radio, picked?.id === e.id && s.radioOn]}>{picked?.id === e.id ? <Check size={13} strokeWidth={2.5} color={color.onAccent} /> : null}</View>
              <View style={{ flex: 1, gap: 2 }}>
                <T variant="body">{e.title}</T>
                <T variant="caption">{timeRange(e.startsAt, e.endsAt)}</T>
                {e.location ? (
                  <T variant="caption" numberOfLines={1}>
                    {e.location}
                  </T>
                ) : null}
              </View>
            </Pressable>
          ))
        )}
      </ListGroup>

      {busy ? (
        <Card style={s.busy}>
          <ActivityIndicator color={color.accent} />
          <View style={{ flex: 1, gap: 2 }}>
            <T variant="label">Looking up “{picked?.title}”</T>
            <T variant="caption">Organizers, speakers, theme and the event page…</T>
          </View>
        </Card>
      ) : null}

      {candidates?.map((c, i) => (
        <Animated.View key={`${c.title}-${i}`} entering={FadeIn.delay(i * 80)}>
          <Card style={{ gap: space.sm, marginBottom: space.lg }}>
            <T variant="heading">{c.title}</T>
            <T variant="caption">{timeRange(c.startsAt, c.endsAt)}</T>
            {c.brief.theme ? <T variant="body">{c.brief.theme}</T> : null}
            {c.brief.summary ? <T variant="meta">{c.brief.summary}</T> : null}
            {c.brief.sources.length ? <T variant="caption">{c.brief.sources.length} source{c.brief.sources.length > 1 ? 's' : ''} found on the web</T> : <T variant="caption">From your calendar</T>}
            <Button label={matching ? 'This is the event' : 'Add to my events'} onPress={() => onPick(c, `c${i}`, picked!.id)} loading={saving === `c${i}`} disabled={saving !== null} kind={i === 0 ? 'primary' : 'secondary'} />
          </Card>
        </Animated.View>
      ))}
    </>
  );
}

// ---------------------------------------------------------------- Add my own

function AddOwn({ at, saving, onSave }: { at: number | null; saving: boolean; onSave: (b: NewEvent) => void }) {
  const [title, setTitle] = useState('');
  const [range, setRange] = useState<Range>(() => (at ? { start: at - H, end: at + 2 * H } : nextEvening()));
  const [picking, setPicking] = useState(false);
  const [venue, setVenue] = useState('');
  const [city, setCity] = useState('');
  const [url, setUrl] = useState('');
  const [goal, setGoal] = useState('');

  return (
    <>
      <View style={s.box}>
        <Field icon={<Type size={18} strokeWidth={1.75} color={color.secondary} />} value={title} onChangeText={setTitle} placeholder="Event name" autoCapitalize="sentences" autoFocus />
        <View style={s.sep} />
        <Pressable onPress={() => setPicking(true)} style={({ pressed }) => [s.field, pressed && isIOS && { backgroundColor: color.chip }]} accessibilityRole="button" accessibilityLabel={`Date and time, ${rangeLabel(range)}`}>
          <Clock size={18} strokeWidth={1.75} color={color.secondary} />
          <T variant="body" style={{ flex: 1 }}>
            {rangeLabel(range)}
          </T>
          <T variant="label" color={color.accent}>
            Change
          </T>
        </Pressable>
        <View style={s.sep} />
        <Field icon={<MapPin size={18} strokeWidth={1.75} color={color.secondary} />} value={venue} onChangeText={setVenue} placeholder="Venue (optional)" autoCapitalize="words" />
        <View style={s.sep} />
        <Field icon={<MapPin size={18} strokeWidth={1.75} color="transparent" />} value={city} onChangeText={setCity} placeholder="City (optional)" autoCapitalize="words" />
        <View style={s.sep} />
        <Field icon={<Link2 size={18} strokeWidth={1.75} color={color.secondary} />} value={url} onChangeText={setUrl} placeholder="Link (optional)" keyboardType="url" />
      </View>

      <View style={[s.goalHead, { marginTop: space.xl }]}>
        <Target size={16} strokeWidth={1.75} color={color.secondary} />
        <T variant="meta">Your goal at this event (optional)</T>
      </View>
      <OptionList options={GOAL_OPTIONS} value={goal ? [goal] : []} max={2} onChange={(v) => setGoal(v.filter((x) => x !== goal)[0] ?? '')} />

      <Button
        label="Save event"
        icon={<CalendarPlus size={18} strokeWidth={1.75} color={color.onAccent} />}
        onPress={() =>
          onSave({
            title: title.trim(),
            startsAt: range.start,
            endsAt: range.end,
            venue: venue.trim() || undefined,
            city: city.trim() || undefined,
            url: url.trim() || undefined,
            source: 'manual',
            goal: goal || undefined,
          })
        }
        loading={saving}
        disabled={!title.trim()}
        style={{ marginTop: space.xl }}
      />
      <T variant="caption" style={{ textAlign: 'center', marginTop: space.md }}>
        Conversations recorded during this time join the event automatically.
      </T>

      <DateTimeSheet
        visible={picking}
        value={range}
        onCancel={() => setPicking(false)}
        onDone={(r) => {
          setRange(r);
          setPicking(false);
        }}
      />
    </>
  );
}

// ---------------------------------------------------------------- shared

function Segmented<K extends string>({ value, options, onChange }: { value: K; options: { key: K; label: string }[]; onChange: (k: K) => void }) {
  return (
    <View style={s.seg} accessibilityRole="tablist">
      {options.map((o) => (
        <Pressable
          key={o.key}
          onPress={() => {
            haptic.tap();
            onChange(o.key);
          }}
          accessibilityRole="tab"
          accessibilityState={{ selected: value === o.key }}
          style={[s.segItem, value === o.key && s.segOn]}
        >
          <T variant="label" color={value === o.key ? color.ink : color.secondary}>
            {o.label}
          </T>
        </Pressable>
      ))}
    </View>
  );
}

function Field({ icon: ic, ...props }: { icon: React.ReactNode } & React.ComponentProps<typeof TextInput>) {
  return (
    <View style={s.field}>
      {ic}
      <TextInput autoCapitalize="none" autoCorrect={false} clearButtonMode="while-editing" placeholderTextColor={color.secondary} {...props} style={s.input} />
    </View>
  );
}

const s = StyleSheet.create({
  content: { paddingHorizontal: layout.screenPaddingX, paddingTop: space.sm, paddingBottom: space.xxxl },
  groupHeader: { marginLeft: space.xs, marginTop: space.lg, marginBottom: space.sm, textTransform: 'uppercase', fontSize: 12, letterSpacing: 0.4 },
  box: { backgroundColor: color.surface, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, borderColor: color.borderSubtle, overflow: 'hidden' },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: color.borderSubtle, marginLeft: 46 },
  field: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, minHeight: 52 },
  input: { flex: 1, fontFamily: font.body, fontSize: 16, color: color.ink, paddingVertical: space.md },
  seg: { flexDirection: 'row', backgroundColor: color.chip, borderRadius: 10, padding: 2 },
  segItem: { flex: 1, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: color.surface, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  result: { backgroundColor: color.surface, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, borderColor: color.borderSubtle, overflow: 'hidden', marginBottom: space.lg },
  flyer: { width: '100%', aspectRatio: 16 / 9, backgroundColor: color.chip },
  flyerEmpty: { alignItems: 'center', justifyContent: 'center', aspectRatio: 3.2 },
  resultBody: { padding: space.lg, gap: space.sm },
  resultActions: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.xs },
  openBtn: { width: 52, height: 52, borderRadius: radius.pill, borderWidth: 1, borderColor: color.border, alignItems: 'center', justifyContent: 'center' },
  conf: { paddingHorizontal: space.sm, height: 24, borderRadius: radius.pill, backgroundColor: color.chip, justifyContent: 'center' },
  entry: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: color.border, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  radioOn: { backgroundColor: color.accent, borderColor: color.accent },
  busy: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginBottom: space.lg },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, minHeight: 48 },
  searching: { alignItems: 'center', gap: space.lg, paddingVertical: space.xl, paddingHorizontal: space.lg, marginTop: space.lg, backgroundColor: color.surface, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, borderColor: color.borderSubtle },
  searchingCompact: { alignItems: 'stretch', paddingVertical: space.lg, gap: space.md },
  radarWrap: { width: 150, height: 150, alignItems: 'center', justifyContent: 'center' },
  pulse: { position: 'absolute', width: 150, height: 150, borderRadius: 75, borderWidth: 2, borderColor: color.accent },
  radarCore: { width: 58, height: 58, borderRadius: 29, backgroundColor: color.accent, alignItems: 'center', justifyContent: 'center' },
  track: { alignSelf: 'stretch', height: 4, borderRadius: 2, backgroundColor: color.borderSubtle, overflow: 'hidden' },
  fill: { height: 4, backgroundColor: color.accent },
  lanes: { alignSelf: 'stretch', gap: space.sm },
  lane: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 24 },
  goalHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: space.xs, marginBottom: space.sm },
});
