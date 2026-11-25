import { router, Stack, useLocalSearchParams } from 'expo-router';
import { ChevronDown , FileX } from 'lucide-react-native';
import { EmptyState } from '@/components/States';
import { useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { T, Tag } from '@/components/ui';
import { isShownAsAgreed } from '@/data/consent';
import { LOW_CONFIDENCE, offset } from '@/data/format';
import { Rate } from '@/components/Rate';
import { useStore } from '@/data/store';
import type { Segment } from '@/data/types';
import { color, layout, radius, space } from '@/theme';
import { haptic } from '@/theme/platform';

const isLow = (seg: Segment) => seg.confidence !== null && seg.confidence < LOW_CONFIDENCE;

/** Full transcript (FR13–FR14). Opens at ?t=. Header button steps through low-confidence parts. */
export default function Transcript() {
  const { id, t } = useLocalSearchParams<{ id: string; t?: string }>();
  const c = useStore().get(id);
  const list = useRef<FlatList<Segment>>(null);
  const segments = useMemo(() => (c && isShownAsAgreed(c) ? c.transcript : []), [c]);

  const initialIndex = useMemo(() => {
    if (t === undefined) return 0;
    const i = segments.findIndex((seg) => seg.t >= Number(t));
    return i < 0 ? 0 : i;
  }, [segments, t]);
  const [active, setActive] = useState<number | null>(t === undefined ? null : initialIndex);

  const lowIdx = useMemo(() => segments.map((seg, i) => (isLow(seg) ? i : -1)).filter((i) => i >= 0), [segments]);

  const jumpNextLow = () => {
    if (!lowIdx.length) return;
    haptic.tap();
    const next = lowIdx.find((i) => i > (active ?? -1)) ?? lowIdx[0];
    setActive(next);
    list.current?.scrollToIndex({ index: next, animated: true, viewPosition: 0.3 });
  };

  if (!c || !isShownAsAgreed(c)) {
    return (
      <View style={s.missing}>
        <EmptyState
          Icon={FileX}
          title="Transcript not available"
          body="It was deleted, or it was never recorded because not everyone agreed."
          action={{ label: 'Back to conversations', onPress: () => router.dismissTo('/') }}
        />
      </View>
    );
  }

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: lowIdx.length
            ? () => (
                <Pressable
                  onPress={jumpNextLow}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Next low-confidence part"
                  style={s.nextBtn}
                >
                  <T variant="label" color={color.accent}>
                    {lowIdx.length} low
                  </T>
                  <ChevronDown size={18} strokeWidth={2} color={color.accent} />
                </Pressable>
              )
            : undefined,
        }}
      />
      <FlatList
        ref={list}
        data={segments}
        keyExtractor={(seg, i) => `${seg.t}-${i}`}
        contentInsetAdjustmentBehavior="automatic"
        initialScrollIndex={initialIndex}
        onScrollToIndexFailed={({ index }) =>
          setTimeout(() => list.current?.scrollToIndex({ index, animated: false, viewPosition: 0.3 }), 80)
        }
        contentContainerStyle={s.content}
        ListHeaderComponent={
          <T variant="meta" style={{ marginVertical: space.md }}>
            {c.title}
          </T>
        }
        renderItem={({ item, index }) => <Row seg={item} highlighted={index === active} />}
        ListFooterComponent={
          <View style={{ marginTop: space.xl }}>
            <Rate conversationId={c.id} target="transcript" />
          </View>
        }
      />
    </>
  );
}

function Row({ seg, highlighted }: { seg: Segment; highlighted: boolean }) {
  const low = isLow(seg);
  const badge = seg.speaker === 'Badge';
  return (
    <View
      style={[s.row, highlighted && s.highlight]}
      accessible
      accessibilityLabel={`${offset(seg.t)}, ${seg.speaker}${low ? ', low confidence' : ''}: ${seg.text}`}
    >
      <T variant="meta" style={s.time}>
        {offset(seg.t)}
      </T>
      <View style={{ flex: 1, gap: space.xs }}>
        <T variant="label" color={color.secondary}>
          {badge ? 'Badge announcement' : seg.speaker}
        </T>
        <T variant="body" color={badge ? color.secondary : undefined} style={low ? s.low : undefined}>
          {seg.text}
        </T>
        {low ? <Tag label="Low confidence" /> : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  content: { paddingHorizontal: layout.screenPaddingX, paddingBottom: space.xxxl },
  nextBtn: { flexDirection: 'row', alignItems: 'center', gap: 2, height: 40, paddingHorizontal: space.xs },
  row: {
    flexDirection: 'row',
    gap: space.md,
    paddingVertical: space.md,
    paddingHorizontal: space.sm,
    marginHorizontal: -space.sm,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  highlight: { backgroundColor: color.surface, borderColor: color.accent },
  time: { width: 48, fontVariant: ['tabular-nums'], paddingTop: 2 },
  low: { textDecorationLine: 'underline', textDecorationStyle: 'dotted', textDecorationColor: color.slate },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.sm, padding: space.xl },
});
