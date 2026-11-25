import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioPlayer, useAudioRecorder } from 'expo-audio';
import { File } from 'expo-file-system';
import { useKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import { Check } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, BackHandler, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Card, Logo, T } from '@/components/ui';
import { ANNOUNCEMENT } from '@/data/announcement';
import { api } from '@/data/api';
import { offset } from '@/data/format';
import { useStore } from '@/data/store';
import { enqueue, fileCrc, inbox, whenDecided } from '@/data/uploads';
import { color, layout, radius, space } from '@/theme';
import { haptic } from '@/theme/platform';

type Phase = 'starting' | 'announcing' | 'recording' | 'checking' | 'queued' | 'deleted' | 'denied';
/** Length of assets/audio/announce.m4a (firmware/tools/make_prompts.sh). */
const ANNOUNCE_MS = 9978; // length of assets/audio/announce.m4a (npm run prompts in server/)
const CHECK_STEPS = ['Saved on the phone', 'Uploaded', 'Checking that everyone said yes'];

/**
 * Phone microphone recording: the "virtual badge" (PRD R2). Same announcement, same double-press-style
 * delete, same upload queue and cloud consent check as the NBeta badge (FR1-FR9).
 * The green dot is the badge LED: the only place in the app where green appears.
 */
export default function Record() {
  useKeepAwake();
  const insets = useSafeAreaInsets();
  const { showToast, kickUploads, online, refresh, processing } = useStore();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const announce = useAudioPlayer(require('../../assets/audio/announce.m4a'));
  const deleted = useAudioPlayer(require('../../assets/audio/deleted.m4a'));
  const [phase, setPhase] = useState<Phase>('starting');
  const [sec, setSec] = useState(0);
  const [step, setStep] = useState(0);
  const startedAt = useRef(0);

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
      const dest = new File(inbox(), `phone-${startedAt.current}.m4a`);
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
      router.replace(`/consent/${id}`);
    } catch {
      showToast({ message: 'Could not save the recording. Nothing was kept.' });
      router.back();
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

  return (
    <View style={[s.root, { paddingTop: insets.top + space.md, paddingBottom: insets.bottom + space.lg }]}>
      <View style={s.top}>
        <Logo size={22} />
        {live ? <LivePill /> : null}
      </View>

      {phase === 'starting' ? (
        <View style={s.center}>
          <ActivityIndicator color={color.accent} />
        </View>
      ) : phase === 'denied' ? (
        <Animated.View entering={FadeIn} style={s.center}>
          <T variant="title">Microphone is off</T>
          <T variant="meta" style={{ textAlign: 'center' }}>
            Allow the microphone in Settings to record with the phone.
          </T>
          <Button label="Close" onPress={() => router.back()} style={{ marginTop: space.lg }} />
        </Animated.View>
      ) : phase === 'deleted' ? (
        <Animated.View entering={FadeIn} style={s.center}>
          <T variant="title">Recording deleted</T>
          <T variant="meta">Nothing was saved or uploaded.</T>
        </Animated.View>
      ) : phase === 'queued' ? (
        <Animated.View entering={FadeIn} style={s.center}>
          <T variant="title">Saved on the phone</T>
          <T variant="meta" style={{ textAlign: 'center' }}>
            It uploads and is checked for everyone’s yes when you are online. It appears on the home screen then.
          </T>
          <Button label="Done" onPress={() => router.back()} style={{ marginTop: space.lg }} />
        </Animated.View>
      ) : phase === 'checking' ? (
        <Animated.View entering={FadeIn} style={s.center}>
          <T variant="title" style={{ marginBottom: space.xl }}>
            Did everyone agree?
          </T>
          <View style={{ gap: space.lg, alignSelf: 'stretch', paddingHorizontal: space.xl }}>
            {CHECK_STEPS.map((label, i) => (
              <View key={label} style={s.stepRow}>
                <View style={s.stepIcon}>
                  {i < step ? (
                    <Check size={18} strokeWidth={2.5} color={color.accent} />
                  ) : i === step ? (
                    <ActivityIndicator size="small" color={color.accent} />
                  ) : (
                    <View style={s.stepDot} />
                  )}
                </View>
                <T variant="body" color={i <= step ? color.ink : color.secondary}>
                  {label}
                </T>
              </View>
            ))}
          </View>
        </Animated.View>
      ) : (
        <>
          <View style={s.timerWrap}>
            <T
              variant="display"
              style={s.timer}
              accessibilityRole="timer"
              accessibilityLabel={`Elapsed ${Math.floor(sec / 60)} minutes ${sec % 60} seconds`}
            >
              {offset(sec)}
            </T>
            <T variant="meta">{phase === 'announcing' ? 'Playing the announcement…' : 'Listening for everyone’s yes'}</T>
          </View>

          <Card style={{ gap: space.sm }}>
            <T variant="meta">{phase === 'announcing' ? 'Now playing' : 'Announcement played'}</T>
            <T variant="body">{ANNOUNCEMENT}</T>
            {phase === 'announcing' ? <AnnounceProgress /> : null}
          </Card>

          <View style={{ flex: 1 }} />

          <View style={s.controls}>
            <Pressable
              onPress={() => void stop()}
              accessibilityRole="button"
              accessibilityLabel="Stop recording"
              accessibilityHint="Stops and checks that everyone agreed"
              style={({ pressed }) => [s.stopOuter, pressed && { transform: [{ scale: 0.96 }] }]}
            >
              <View style={s.stopInner} />
            </Pressable>
            <T variant="label">Stop</T>
            <Button kind="text" label="Stop and delete" onPress={() => void deleteNow()} />
            <T variant="caption" style={{ textAlign: 'center' }}>
              Anyone says no? Stop and delete. On the badge: double press.
            </T>
          </View>
        </>
      )}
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
  root: { flex: 1, backgroundColor: color.bg, paddingHorizontal: layout.screenPaddingX, gap: space.xl },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', height: 40 },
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
  timerWrap: { alignItems: 'center', gap: space.xs, marginTop: space.xl },
  timer: { fontSize: 64, lineHeight: 72, fontVariant: ['tabular-nums'] },
  track: { height: 3, borderRadius: 2, backgroundColor: color.borderSubtle, overflow: 'hidden', marginTop: space.xs },
  fill: { height: 3, backgroundColor: color.accent },
  controls: { alignItems: 'center', gap: space.sm },
  stopOuter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 3,
    borderColor: color.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopInner: { width: 28, height: 28, borderRadius: 6, backgroundColor: color.ink },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.sm },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  stepIcon: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  stepDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.borderSubtle },
});
