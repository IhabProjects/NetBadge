import { ScrollView, StyleSheet, View } from 'react-native';

import { Card, T } from '@/components/ui';
import { ANNOUNCEMENT } from '@/data/announcement';
import { color, layout, radius, space } from '@/theme';

const STEPS: { title: string; body: string }[] = [
  {
    title: 'Press once to start',
    body: 'The badge plays the announcement and its light stays on while it records.',
  },
  {
    title: 'Everyone says yes',
    body: 'NetBadge keeps a conversation only if at least two people are heard and every one of them clearly agrees.',
  },
  {
    title: 'Anyone says no, it is deleted',
    body: 'A no, or no clear answer, deletes the audio and transcript. You only see “Not recorded”, the time and the reason.',
  },
  {
    title: 'Double press to stop and delete',
    body: 'At any moment. The badge says “Recording deleted” and nothing is uploaded.',
  },
  {
    title: 'Delete any time',
    body: 'Two taps remove the summary, transcript and any audio from your phone and the cloud.',
  },
];

export default function HowItWorks() {
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content}>
      <T variant="meta" style={{ marginBottom: space.sm }}>
        What the badge says
      </T>
      <Card style={{ marginBottom: space.xl }}>
        <T variant="body">“{ANNOUNCEMENT}”</T>
      </Card>

      {STEPS.map((st, i) => (
        <View key={st.title} style={s.step}>
          <View style={s.num}>
            <T variant="label" color={color.onAccent}>
              {i + 1}
            </T>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <T variant="heading">{st.title}</T>
            <T variant="body" color={color.secondary}>
              {st.body}
            </T>
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  content: { paddingHorizontal: layout.screenPaddingX, paddingTop: space.md, paddingBottom: space.xxxl },
  step: { flexDirection: 'row', gap: space.md, marginBottom: space.xl },
  num: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    backgroundColor: color.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
});
