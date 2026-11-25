import { requestRecordingPermissionsAsync, setAudioModeAsync, useAudioPlayer, useAudioRecorder } from 'expo-audio';
import { File } from 'expo-file-system';
import { useKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import { Check, Clock, MicOff, ShieldCheck, Smartphone, Square, Trash2, UploadCloud, Volume2, WifiOff, X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, BackHandler, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Card, ListGroup, ListRow, T } from '@/components/ui';
import { ANNOUNCEMENT } from '@/data/announcement';
import { api } from '@/data/api';
import { offset } from '@/data/format';
import { eventTitle } from '@/data/events';
import { useStore } from '@/data/store';
import { checkLive, PHONE_RECORDING, type LiveResult, type QuickResult } from '@/data/liveConsent';
import { enqueue, fileCrc, inbox, whenDecided } from '@/data/uploads';
import { color, font, layout, radius, space } from '@/theme';
import { haptic } from '@/theme/platform';

type Phase = 'starting' | 'announcing' | 'recording' | 'checking' | 'queued' | 'deleted' | 'denied';
const ANNOUNCE_MS = 9978; // length of assets/audio/announce.m4a (npm run prompts in server/)
// Fast words check every 2 s. The speaker check runs as soon as the words check hears a yes or a no
// (at most every 2.5 s), and then every 4 s while a decision is pending. A "no" is only shown once the
// speaker check confirms a real voice said it (the fast check can mishear noise as "No.").
const LIVE_EVERY_MS = 2000;
const VOICES_MIN_GAP_MS = 2500;
const VOICES_EVERY_MS = 4000;
/** The announcement often starts a little after the recording; skip this much extra so its tail is not checked. */
const ANNOUNCE_MARGIN_S = 1;
const LIVE_UNTIL_SEC = 36; // consent window (30 s) + a little for the last words

const CHECK_STEPS = [
  { title: 'Saved on the phone', hint: 'Kept until the server confirms it arrived', Icon: Smartphone },
  { title: 'Uploaded', hint: 'Sent encrypted to the NetBadge server', Icon: UploadCloud },
  { title: 'Everyone said yes?', hint: 'Listening for a yes from every voice', Icon: ShieldCheck },
];

/**
 * Phone microphone recording: the "virtual badge" (PRD R2). Same announcement, same double-press-style
 * delete, same upload queue and cloud consent check as the NBeta badge (FR1-FR9).
 * The green dot is the badge LED: the only place in the app where green appears.
 */
export default function Record() {
  useKeepAwake();
  const insets = useSafeAreaInsets();
  const { showToast, kickUploads, online, refresh, processing, events } = useStore();
  const attendingEv = events.find((e) => e.attending);
  const attendingTitle = attendingEv ? eventTitle(attendingEv) : null;
  const recorder = useAudioRecorder(PHONE_RECORDING);
  const announce = useAudioPlayer(require('../../assets/audio/announce.m4a'));
  const deleted = useAudioPlayer(require('../../assets/audio/deleted.m4a'));
  const [phase, setPhase] = useState<Phase>('starting');
  const [sec, setSec] = useState(0);
  const [step, setStep] = useState(0);
  const startedAt = useRef(0);
  const left = useRef(false); // closed during checking: do not navigate when the result arrives
  const [level, setLevel] = useState<number[]>(() => Array(BARS).fill(0));
  const [wait, setWait] = useState(0);
  const [liveRes, setLiveRes] = useState<LiveResult | null>(null);
  const [quick, setQuick] = useState<QuickResult | null>(null);
  const [liveState, setLiveState] = useState<'idle' | 'checking' | 'offline' | 'closed' | 'agreed'>('idle');

  // Live consent preview (phone only), two lanes after the announcement, until the 30 s window is heard:
  // fast = words only (every 2 s); voices = speaker-labelled, run as soon as the fast lane hears a yes or a no.
  // Display only: it never blocks anything; the full check runs after Stop.
  useEffect(() => {
    if (phase !== 'recording') return;
    let done = false;
    let fastBusy = false;
    let voicesBusy = false;
    let seq = 0;
    let heardSomething = false;
    let lastVoices = 0;
    const skip = Math.round(ANNOUNCE_MS / 100) / 10 + ANNOUNCE_MARGIN_S;
    const over = () => (Date.now() - startedAt.current) / 1000 > LIVE_UNTIL_SEC;
    const declined = () => {
      done = true;
      haptic.warning();
      AccessibilityInfo.announceForAccessibility('Someone said no. Delete the recording.');
    };
    const runVoices = (uri: string) => {
      voicesBusy = true;
      lastVoices = Date.now();
      void checkLive(uri, seq++, 'voices', skip).then((r) => {
        voicesBusy = false;
        if (done || !r) return;
        setLiveRes(r);
        if (r.decision === 'declined') declined();
        else if (r.decision === 'agreed') {
          // Two voices said yes: done. Stop checking so nothing distracts the conversation.
          done = true;
          setLiveState('agreed');
          haptic.success();
          AccessibilityInfo.announceForAccessibility('Everyone said yes. You are good to talk.');
        }
      });
    };
    const tick = () => {
      if (done) return;
      if (over()) {
        done = true;
        setLiveState('closed');
        return;
      }
      if (!online || !recorder.uri) return setLiveState('offline');
      setLiveState('checking');
      const uri = recorder.uri;
      if (!fastBusy) {
        fastBusy = true;
        void checkLive(uri, seq, 'fast', skip).then((q) => {
          fastBusy = false;
          if (done || !q) return;
          setQuick(q);
          if (q.said !== 'none') {
            heardSomething = true;
            // Confirm who said it right away instead of waiting for the next round.
            if (!voicesBusy && Date.now() - lastVoices >= VOICES_MIN_GAP_MS) runVoices(uri);
          }
        });
      }
      if (!voicesBusy && heardSomething && Date.now() - lastVoices >= VOICES_EVERY_MS) runVoices(uri);
    };
    const t = setInterval(tick, LIVE_EVERY_MS);
    const first = setTimeout(tick, 1200); // give the first words a moment to be recorded
    return () => {
      done = true;
      clearInterval(t);
      clearTimeout(first);
    };
  }, [phase, online, recorder]);

  // Rolling mic level (dBFS -60..0 -> 0..1).
  useEffect(() => {
    if (phase !== 'announcing' && phase !== 'recording') return;
    const t = setInterval(() => {
      const v = Math.max(0, Math.min(1, ((recorder.getStatus().metering ?? -160) + 60) / 60));
      setLevel((l) => [...l.slice(1), v]);
    }, 120);
    return () => clearInterval(t);
  }, [phase, recorder]);

  useEffect(() => {
    if (phase !== 'checking') return;
    const t = setInterval(() => setWait((w) => w + 1), 1000);
    return () => clearInterval(t);
  }, [phase]);

  // Start: permission, then record and play the announcement into the recording (FR3).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) return !cancelled && setPhase('denied');
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      if (cancelled) return;
      recorder.record();
      startedAt.current = Date.now();
      announce.play();
      haptic.impact();
      setPhase('announcing');
    })().catch(() => {
      if (!cancelled) {
        showToast({ message: 'Could not start the microphone.' });
        router.back();
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (phase !== 'announcing') return;
    const t = setTimeout(() => setPhase((p) => (p === 'announcing' ? 'recording' : p)), ANNOUNCE_MS);
    return () => clearTimeout(t);
  }, [phase]);

  // Timer runs from the start: the announcement is part of the recording (FR3).
  useEffect(() => {
    if (phase !== 'announcing' && phase !== 'recording') return;
    const t = setInterval(() => setSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [phase]);

  // Android back must not silently end or discard a recording.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (phase === 'announcing' || phase === 'recording') {
        haptic.warning();
        showToast({ message: 'Use Stop to end the recording' });
        return true;
      }
      return phase === 'checking';
    });
    return () => sub.remove();
  }, [phase, showToast]);

  const stop = async () => {
    haptic.impact();
    announce.pause();
    setPhase('checking');
    AccessibilityInfo.announceForAccessibility('Recording stopped. Checking that everyone agreed.');
    try {
      await recorder.stop();
      const src = new File(recorder.uri!);
      const ext = recorder.uri!.slice(recorder.uri!.lastIndexOf('.'));
      const dest = new File(inbox(), `phone-${startedAt.current}${ext}`);
      src.move(dest);
      const crc = await fileCrc(dest);
      const clientUploadId = `phone-${startedAt.current}-${crc}`;
      const decided = whenDecided(clientUploadId);
      await enqueue({ clientUploadId, uri: dest.uri, startedAt: startedAt.current, source: 'phone', crc32: crc, size: dest.size ?? 0 });
      setStep(1);
      if (!online) {
        setPhase('queued');
        return;
      }
      kickUploads();
      const id = await Promise.race([decided, new Promise<null>((r) => setTimeout(() => r(null), 10 * 60 * 1000))]);
      if (!id) {
        setPhase('queued');
        return;
      }
      setStep(3);
      await refresh();
      if (!left.current) router.replace(`/consent/${id}`);
    } catch {
      showToast({ message: 'Could not save the recording. Nothing was kept.' });
      if (!left.current) router.back();
    }
  };

  // Uploaded = the server has it (processing) -> step 2.
  useEffect(() => {
    if (phase === 'checking' && step === 1 && processing.some((p) => p.startedAt === startedAt.current)) setStep(2);
  }, [phase, step, processing]);

  // FR5: same as a double press on the badge. Nothing saved, nothing uploaded.
  const deleteNow = async () => {
    haptic.warning();
    announce.pause();
    setPhase('deleted');
    deleted.play();
    AccessibilityInfo.announceForAccessibility('Recording deleted');
    try {
      await recorder.stop();
      if (recorder.uri) new File(recorder.uri).delete();
    } catch {
      // nothing to delete
    }
    api.event('phone_declined', { count: 1 });
    setTimeout(() => router.back(), 1500);
  };

  const live = phase === 'announcing' || phase === 'recording';
  const close = () => {
    left.current = true;
    router.back();
  };

  return (
    <View style={[s.root, { paddingTop: insets.top + space.sm, paddingBottom: insets.bottom + space.md }]}>
      <View style={s.header}>
        <View style={{ flex: 1 }}>
          <T variant="meta" numberOfLines={1}>
            {live ? (attendingTitle ? `Saving to ${attendingTitle}` : 'Phone recording') : phase === 'checking' ? 'After recording' : 'NetBadge'}
          </T>
          <T variant="heading">
            {phase === 'announcing' ? 'Playing the announcement' : live ? (sec < 30 ? 'Waiting for everyone’s yes' : 'In conversation') : phase === 'checking' ? 'Checking consent' : ' '}
          </T>
        </View>
        {live ? <LivePill /> : null}
        {phase === 'checking' ? <Button kind="text" label="Close" onPress={close} /> : null}
      </View>

      {phase === 'starting' ? (
        <View style={s.center}>
          <ActivityIndicator color={color.accent} />
          <T variant="meta">Starting the microphone…</T>
        </View>
      ) : phase === 'denied' ? (
        <Animated.View entering={FadeIn} style={s.center}>
          <View style={s.bigIcon}>
            <MicOff size={28} strokeWidth={1.75} color={color.ink} />
          </View>
          <T variant="title">Microphone is off</T>
          <T variant="meta" style={{ textAlign: 'center' }}>
            Allow the microphone in Settings to record with the phone.
          </T>
          <Button label="Close" onPress={() => router.back()} style={s.wide} />
        </Animated.View>
      ) : phase === 'deleted' ? (
        <Animated.View entering={FadeIn} style={s.center}>
          <View style={s.bigIcon}>
            <Trash2 size={28} strokeWidth={1.75} color={color.ink} />
          </View>
          <T variant="title">Recording deleted</T>
          <T variant="meta">Nothing was saved or uploaded.</T>
        </Animated.View>
      ) : phase === 'queued' ? (
        <Animated.View entering={FadeIn} style={{ flex: 1 }}>
          <ListGroup header="Saved on this phone" footer="It uploads and is checked for everyone’s yes as soon as you are online. The result appears on Conversations.">
            <ListRow icon={<Smartphone size={20} strokeWidth={1.75} color={color.ink} />} title="Recording" value={offset(sec)} />
            <ListRow icon={<WifiOff size={20} strokeWidth={1.75} color={color.ink} />} title="Waiting for internet" subtitle="Kept encrypted on the phone until it uploads" />
          </ListGroup>
          <View style={{ flex: 1 }} />
          <Button label="Done" onPress={() => router.back()} />
        </Animated.View>
      ) : phase === 'checking' ? (
        <Animated.View entering={FadeIn} style={{ flex: 1 }}>
          <Card style={s.summary}>
            <View style={s.summaryCol}>
              <T variant="caption">Length</T>
              <T style={s.summaryValue}>{offset(sec)}</T>
            </View>
            <View style={s.vsep} />
            <View style={s.summaryCol}>
              <T variant="caption">Source</T>
              <T style={s.summaryValue}>Phone</T>
            </View>
            <View style={s.vsep} />
            <View style={s.summaryCol}>
              <T variant="caption">Checking</T>
              <T style={s.summaryValue}>{`${wait}s`}</T>
            </View>
          </Card>

          <ListGroup
            header="Progress"
            footer="Kept only if every voice said yes in the first 30 seconds. If not, the audio is deleted and only the time is shown."
          >
            {CHECK_STEPS.map((st, i) => (
              <ListRow
                key={st.title}
                icon={
                  i < step ? (
                    <Check size={20} strokeWidth={2.25} color={color.accent} />
                  ) : i === step ? (
                    <ActivityIndicator size="small" color={color.accent} />
                  ) : (
                    <st.Icon size={20} strokeWidth={1.75} color={color.slate} />
                  )
                }
                title={st.title}
                subtitle={st.hint}
                value={i < step ? 'Done' : i === step ? 'Now' : undefined}
              />
            ))}
          </ListGroup>

          <View style={{ flex: 1 }} />
          <T variant="caption" style={{ textAlign: 'center', marginBottom: space.sm }}>
            Usually under a minute. You can close this: checking continues and the result appears on Conversations.
          </T>
          <Button kind="secondary" label="Continue in the background" onPress={close} />
        </Animated.View>
      ) : (
        <>
          <Card style={s.hero}>
            <T
              variant="display"
              style={s.timer}
              accessibilityRole="timer"
              accessibilityLabel={`Elapsed ${Math.floor(sec / 60)} minutes ${sec % 60} seconds`}
            >
              {offset(sec)}
            </T>
            <Meter level={level} />
            <Stages sec={sec} announcing={phase === 'announcing'} />
          </Card>

          {phase === 'announcing' ? (
            <Card style={{ gap: space.sm }}>
              <View style={s.rowCenter}>
                <Volume2 size={16} strokeWidth={1.75} color={color.secondary} />
                <T variant="meta">Playing the announcement</T>
              </View>
              <T variant="body">{ANNOUNCEMENT}</T>
              <AnnounceProgress />
            </Card>
          ) : (
            <LiveConsent res={liveRes} quick={quick} state={liveState} />
          )}

          <View style={{ flex: 1 }} />

          <View style={s.controls}>
            {liveRes?.decision === 'declined' ? (
              <>
                <Button
                  kind="danger"
                  label="Delete now"
                  icon={<Trash2 size={18} strokeWidth={1.75} color={color.onAccent} />}
                  onPress={() => void deleteNow()}
                  style={s.stopBtn}
                />
                <Button kind="secondary" label="Stop and check anyway" onPress={() => void stop()} />
              </>
            ) : (
              <>
                <Button
                  label="Stop and check"
                  icon={<Square size={16} strokeWidth={0} fill={color.onAccent} />}
                  onPress={() => void stop()}
                  style={s.stopBtn}
                />
                <Button
                  kind="secondary"
                  label="Someone said no: delete"
                  icon={<Trash2 size={18} strokeWidth={1.75} color={color.ink} />}
                  onPress={() => void deleteNow()}
                />
              </>
            )}
            <T variant="caption" style={{ textAlign: 'center' }}>
              On the badge: press once to stop, double press to delete.
            </T>
          </View>
        </>
      )}
    </View>
  );
}

const BARS = 32;

/**
 * Live consent strip (preview, phone only). Compact on purpose: people keep talking, the strip updates.
 * Words come first (fast lane), voices fill in when the slower speaker check returns.
 */
function LiveConsent({ res, quick, state }: { res: LiveResult | null; quick: QuickResult | null; state: 'idle' | 'checking' | 'offline' | 'closed' | 'agreed' }) {
  const voices = res?.voices ?? [];
  // A "no" counts only once the speaker check confirms a real voice said it.
  const no = res?.decision === 'declined';
  const maybeNo = !no && quick?.said === 'no';
  const allYes = !no && res?.decision === 'agreed';
  const yes = voices.filter((v) => v.stance === 'yes').length;
  const status = no
    ? 'Someone said no'
    : allYes
      ? `${yes} voices said yes · you’re good to talk`
      : maybeNo
        ? 'Checking what was said…'
      : state === 'offline'
        ? 'Checked after you stop (offline)'
        : voices.length >= 2
          ? `${yes} of ${voices.length} voices said yes`
          : (quick?.yesCount ?? 0) >= 2
            ? 'Heard 2 yeses · confirming voices…'
            : quick?.said === 'yes'
              ? 'Heard a yes'
            : 'Listening for a yes';
  const heard = no ? (voices.find((v) => v.stance === 'no')?.quote ?? quick?.quote) : maybeNo ? '' : quick?.quote || voices.find((v) => v.stance === 'yes')?.quote;
  return (
    <View style={[s.strip, no && s.stripNo]} accessibilityLiveRegion="polite" accessible accessibilityLabel={`Live consent check: ${status}`}>
      <View style={s.liveHead}>
        {no ? (
          <X size={18} strokeWidth={2.25} color={color.onAccent} />
        ) : allYes ? (
          <View style={s.agreedDot} />
        ) : (
          <ShieldCheck size={18} strokeWidth={1.75} color={color.ink} />
        )}
        <T variant="label" color={no ? color.onAccent : color.ink} style={{ flex: 1 }}>
          {status}
        </T>
        {state === 'checking' && !no && !allYes ? <ActivityIndicator size="small" color={color.accent} /> : null}
      </View>
      {heard ? (
        <T variant="meta" color={no ? 'rgba(244,242,238,0.85)' : color.secondary} numberOfLines={1}>
          Heard: “{heard}”
        </T>
      ) : null}
      {voices.length ? (
        <View style={s.voices}>
          {voices.map((v, i) => (
            <View key={v.speaker} style={[s.voiceChip, v.stance === 'yes' && s.voiceYes, v.stance === 'no' && s.voiceNo]}>
              {v.stance === 'yes' ? <Check size={12} strokeWidth={2.5} color={color.accent} /> : v.stance === 'no' ? <X size={12} strokeWidth={2.5} color={color.onAccent} /> : <Clock size={12} strokeWidth={2} color={color.slate} />}
              <T variant="caption" color={v.stance === 'no' ? color.onAccent : color.ink}>
                Voice {i + 1}
              </T>
            </View>
          ))}
        </View>
      ) : null}
      {!no && !allYes ? (
        <T variant="caption" color={color.secondary}>
          {state === 'closed' ? 'Consent window heard. ' : 'Keep talking. '}Checked again on the full recording after you stop.
        </T>
      ) : null}
    </View>
  );
}

/** Live input level: proof the microphone hears the room. */
function Meter({ level }: { level: number[] }) {
  return (
    <View style={s.meter} accessible accessibilityLabel="Microphone level">
      {level.map((v, i) => (
        <View key={i} style={[s.bar, { height: 4 + v * 36, opacity: 0.35 + v * 0.65 }]} />
      ))}
    </View>
  );
}

/** Where the recording is: announcement, consent window (first 30 s), conversation. */
function Stages({ sec, announcing }: { sec: number; announcing: boolean }) {
  const consentEnd = 30;
  const items = [
    { label: 'Announcement', state: announcing ? 'now' : 'done' },
    { label: 'Everyone says yes', state: announcing ? 'next' : sec < consentEnd ? 'now' : 'done' },
    { label: 'Conversation', state: sec < consentEnd ? 'next' : 'now' },
  ] as const;
  return (
    <View style={s.stages}>
      {items.map((it) => (
        <View key={it.label} style={{ flex: 1, gap: space.xs }}>
          <View style={[s.stageBar, it.state !== 'next' && { backgroundColor: color.accent }, it.state === 'now' && { opacity: 0.55 }]} />
          <T variant="caption" color={it.state === 'next' ? color.secondary : color.ink} numberOfLines={1}>
            {it.label}
          </T>
        </View>
      ))}
    </View>
  );
}

function LivePill() {
  const o = useSharedValue(1);
  useEffect(() => {
    o.value = withRepeat(withTiming(0.35, { duration: 900, easing: Easing.inOut(Easing.quad) }), -1, true);
  }, [o]);
  const dot = useAnimatedStyle(() => ({ opacity: o.value }));
  return (
    <View style={s.pill} accessible accessibilityLabel="Recording, badge light on">
      <Animated.View style={[s.dot, dot]} />
      <T variant="label">Recording</T>
    </View>
  );
}

function AnnounceProgress() {
  const w = useSharedValue(0);
  useEffect(() => {
    w.value = withTiming(1, { duration: ANNOUNCE_MS, easing: Easing.linear });
  }, [w]);
  const bar = useAnimatedStyle(() => ({ width: `${w.value * 100}%` }));
  return (
    <View style={s.track}>
      <Animated.View style={[s.fill, bar]} />
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg, paddingHorizontal: layout.screenPaddingX, gap: space.lg },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    height: 32,
    borderRadius: radius.pill,
    backgroundColor: color.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.borderSubtle,
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.agreed },
  hero: { alignItems: 'center', gap: space.lg, paddingVertical: space.xl },
  timer: { fontSize: 64, lineHeight: 72, fontVariant: ['tabular-nums'] },
  meter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, height: 40, alignSelf: 'stretch' },
  bar: { width: 4, borderRadius: 2, backgroundColor: color.accent },
  stages: { flexDirection: 'row', gap: space.sm, alignSelf: 'stretch' },
  stageBar: { height: 4, borderRadius: 2, backgroundColor: color.borderSubtle },
  rowCenter: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  liveHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  agreedDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: color.agreed, marginHorizontal: 3 },
  strip: { backgroundColor: color.surface, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, borderColor: color.borderSubtle, padding: space.lg, gap: space.sm },
  stripNo: { backgroundColor: color.ink, borderColor: color.ink },
  voices: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  voiceChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: space.sm, height: 26, borderRadius: radius.pill, backgroundColor: color.chip },
  voiceYes: { backgroundColor: 'rgba(31,59,92,0.10)' },
  voiceNo: { backgroundColor: 'rgba(244,242,238,0.18)' },
  track: { height: 3, borderRadius: 2, backgroundColor: color.borderSubtle, overflow: 'hidden', marginTop: space.xs },
  fill: { height: 3, backgroundColor: color.accent },
  controls: { gap: space.sm },
  stopBtn: { height: 56 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.sm },
  bigIcon: { width: 64, height: 64, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: color.chip, marginBottom: space.sm },
  wide: { alignSelf: 'stretch', marginTop: space.lg },
  summary: { flexDirection: 'row', paddingVertical: space.lg, marginBottom: space.xl },
  summaryCol: { flex: 1, alignItems: 'center', gap: 2 },
  summaryValue: { fontFamily: font.display, fontSize: 20, lineHeight: 26, color: color.ink, fontVariant: ['tabular-nums'] },
  vsep: { width: StyleSheet.hairlineWidth, backgroundColor: color.borderSubtle },
});
