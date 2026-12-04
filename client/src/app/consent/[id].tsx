import { router, useLocalSearchParams } from 'expo-router';
import { Check, CircleSlash } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AgentSteps } from '@/components/AgentSteps';
import { Button, T } from '@/components/ui';
import { api } from '@/data/api';
import { isShownAsAgreed, notRecordedReason } from '@/data/consent';
import { clock } from '@/data/format';
import { useStore } from '@/data/store';
import type { AgentStep } from '@/data/types';
import { color, font, layout, radius, space } from '@/theme';
import { haptic } from '@/theme/platform';

const NEXT_AGREED = [
  'Transcribed in English, with a confidence mark on every part',
  'Summary points checked against the transcript',
  'Audio deleted from the cloud once the transcript is ready',
];
const NEXT_DECLINED = [
  'Audio deleted from the badge and the cloud',
  'Transcript deleted. No summary was made',
  'Only the time and the reason are kept',
];

/** Consent result (FR7–FR9). Agreed shows the evidence; anything else shows time + reason only. */
export default function Consent() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useStore().get(id);
  const insets = useSafeAreaInsets();
  const agreed = !!c && isShownAsAgreed(c);
  const [steps, setSteps] = useState<AgentStep[] | null>(null);

  // The real agent trace for this conversation; the static list below is only the fallback.
  useEffect(() => {
    if (!id) return;
    api.conversationSteps(id).then(setSteps, () => setSteps([]));
  }, [id]);

  useEffect(() => {
    if (c) (agreed ? haptic.success : haptic.warning)();
  }, [c, agreed]);

  const done = () => router.dismissTo('/');

  if (!c) {
    return (
      <View style={[s.root, s.center, { paddingTop: insets.top }]}>
        <T variant="heading">Conversation not found</T>
        <Button label="Done" onPress={done} style={{ marginTop: space.lg }} />
      </View>
    );
  }

  const next = agreed ? NEXT_AGREED : NEXT_DECLINED;

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        <Animated.View entering={ZoomIn.springify().damping(14)} style={[s.icon, !agreed && { backgroundColor: color.slate }]}>
          {agreed ? <Check size={30} strokeWidth={2.5} color={color.onAccent} /> : <CircleSlash size={30} strokeWidth={2} color={color.onAccent} />}
        </Animated.View>

        <Animated.View entering={FadeIn.delay(100)} style={s.head}>
          <T variant="title" style={s.title} accessibilityRole="header">
            {agreed ? 'Everyone agreed' : 'Not recorded'}
          </T>
          <T variant="body" color={color.secondary} style={{ textAlign: 'center' }}>
            {agreed ? `Conversation at ${clock(c.startedAt)} is saved.` : `${clock(c.startedAt)} · ${notRecordedReason(c)}`}
          </T>
        </Animated.View>

        {agreed && isShownAsAgreed(c) ? (
          <Animated.View entering={FadeInDown.delay(180).duration(260)}>
            <T variant="meta" style={s.label}>
              What each person said
            </T>
            <View style={s.group}>
              {c.consent.map((e, i) => (
                <View key={e.speaker} style={[s.quoteRow, i > 0 && s.divider]}>
                  <View style={s.speaker}>
                    <T style={s.speakerText}>{e.speaker.replace('Speaker ', '')}</T>
                  </View>
                  <T variant="body" style={{ flex: 1 }}>
                    “{e.quote}”
                  </T>
                  <Check size={18} strokeWidth={2.25} color={color.accent} accessibilityLabel="said yes" />
                </View>
              ))}
            </View>
          </Animated.View>
        ) : null}

        {steps?.length ? (
          <Animated.View entering={FadeInDown.delay(260).duration(260)} style={{ marginTop: space.xl }}>
            <AgentSteps steps={steps} showQueued={false} />
          </Animated.View>
        ) : (
          <Animated.View entering={FadeInDown.delay(260).duration(260)} style={{ marginTop: space.xl }}>
            <T variant="meta" style={s.label}>
              {agreed ? 'What happens next' : 'What we did'}
            </T>
            <View style={{ gap: space.md }}>
              {next.map((line) => (
                <View key={line} style={s.nextRow}>
                  <View style={s.bullet} />
                  <T variant="body" style={{ flex: 1 }}>
                    {line}
                  </T>
                </View>
              ))}
            </View>
          </Animated.View>
        )}
      </ScrollView>

      <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, space.lg) }]}>
        {agreed ? (
          <>
            <Button
              label="View summary"
              onPress={() => {
                router.dismissTo('/');
                router.push(`/conversation/${c.id}`);
              }}
            />
            <Button kind="text" label="Done" onPress={done} />
          </>
        ) : (
          <Button label="Done" onPress={done} />
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg },
  center: { alignItems: 'center', justifyContent: 'center' },
  scroll: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: layout.screenPaddingX + space.xs, paddingVertical: space.xl },
  icon: {
    alignSelf: 'center',
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: color.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  head: { gap: space.sm, marginTop: space.lg, marginBottom: space.xxl, alignItems: 'center' },
  title: { fontSize: 30, lineHeight: 36, letterSpacing: -0.4, textAlign: 'center' },
  label: { marginLeft: space.xs, marginBottom: space.sm, textTransform: 'uppercase', fontSize: 12, letterSpacing: 0.4 },
  group: {
    backgroundColor: color.surface,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.borderSubtle,
    overflow: 'hidden',
  },
  quoteRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md + 2 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.borderSubtle },
  speaker: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(31,59,92,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  speakerText: { fontFamily: font.display, fontSize: 14, lineHeight: 18, color: color.accent },
  nextRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingHorizontal: space.xs },
  bullet: { width: 6, height: 6, borderRadius: 3, backgroundColor: color.accent, marginTop: 9 },
  footer: { paddingHorizontal: layout.screenPaddingX + space.xs, paddingTop: space.md, gap: space.xs },
});
