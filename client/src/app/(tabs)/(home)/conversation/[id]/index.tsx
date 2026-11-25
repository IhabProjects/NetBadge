import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Check, FileText, Trash2, TriangleAlert , FileX } from 'lucide-react-native';
import { EmptyState } from '@/components/States';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Rate } from '@/components/Rate';
import { Card, ListGroup, ListRow, T, TimeChip } from '@/components/ui';
import { isShownAsAgreed } from '@/data/consent';
import { clock, LOW_CONFIDENCE, minutes, offset } from '@/data/format';
import { useStore } from '@/data/store';
import type { Point } from '@/data/types';
import { color, icon, layout, space } from '@/theme';
import { confirmDestructive, haptic } from '@/theme/platform';

/** Summary detail (FR15–FR17): each point links to its transcript time. */
export default function Detail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { get, remove } = useStore();
  const c = get(id);

  if (!c || !isShownAsAgreed(c)) {
    return (
      <View style={s.missing}>
        <EmptyState
          Icon={FileX}
          title="Conversation not available"
          body="It was deleted, or it was never recorded because not everyone agreed."
          action={{ label: 'Back to conversations', onPress: () => router.dismissTo('/') }}
        />
      </View>
    );
  }

  const openAt = (t?: number) =>
    router.push(t === undefined ? `/conversation/${c.id}/transcript` : `/conversation/${c.id}/transcript?t=${t}`);
  const low = c.transcript.filter((x) => x.confidence !== null && x.confidence < LOW_CONFIDENCE);

  // FR19: tap 1 = trash, tap 2 = confirm.
  const onDelete = async () => {
    haptic.impact();
    const ok = await confirmDestructive({
      title: 'Delete this conversation?',
      message: 'Summary, transcript and any audio are removed from your phone and the cloud.',
      action: 'Delete',
    });
    if (!ok) return;
    remove(c.id);
    router.back();
  };

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable onPress={onDelete} hitSlop={10} accessibilityRole="button" accessibilityLabel="Delete conversation" style={s.headerBtn}>
              <Trash2 size={22} strokeWidth={icon.stroke} color={color.accent} />
            </Pressable>
          ),
        }}
      />
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content}>
        <View style={s.head}>
          <T variant="title" accessibilityRole="header">
            {c.title}
          </T>
          <View style={s.metaRow}>
            <T variant="meta">
              {clock(c.startedAt)} · {minutes(c.durationSec)}
            </T>
            <View style={s.agreed} accessibilityLabel={`Everyone agreed. The quote is ${c.agreementQuote}`}>
              <Check size={14} strokeWidth={2} color={color.accent} />
              <T variant="caption" color={color.accent}>
                Everyone agreed
              </T>
            </View>
          </View>
        </View>

        {c.summary.kind === 'insufficient' ? (
          <Card style={{ gap: space.xs, marginBottom: space.xl }}>
            <T variant="heading">Not enough to summarise</T>
            <T variant="meta">The conversation was too short or unclear. The transcript is still available.</T>
          </Card>
        ) : (
          <View style={{ gap: space.md, marginBottom: space.xl }}>
            <Section label="Who" points={c.summary.who} onOpen={openAt} empty="Not said in the conversation" />
            <Section label="Discussed" points={c.summary.discussed} onOpen={openAt} />
            <Section label="Follow up" points={c.summary.followUp} onOpen={openAt} empty="Nothing to follow up" />
          </View>
        )}

        <ListGroup
          footer={
            low.length
              ? 'Parts marked low confidence may be transcribed wrong. Check them before you act on them.'
              : undefined
          }
        >
          <ListRow
            icon={<FileText size={22} strokeWidth={icon.stroke} color={color.ink} />}
            title="Full transcript"
            subtitle={`${c.transcript.length} parts`}
            chevron
            onPress={() => openAt()}
          />
          {low.length ? (
            <ListRow
              icon={<TriangleAlert size={22} strokeWidth={icon.stroke} color={color.ink} />}
              title={low.length === 1 ? '1 part may be wrong' : `${low.length} parts may be wrong`}
              subtitle={`First at ${offset(low[0].t)}`}
              chevron
              onPress={() => openAt(low[0].t)}
            />
          ) : null}
        </ListGroup>

        {c.summary.kind === 'points' ? <Rate conversationId={c.id} target="summary" /> : null}
      </ScrollView>
    </>
  );
}

function Section({
  label,
  points,
  onOpen,
  empty,
}: {
  label: string;
  points: Point[];
  onOpen: (t: number) => void;
  empty?: string;
}) {
  return (
    <Card style={{ gap: space.md }}>
      <T variant="heading" accessibilityRole="header">
        {label}
      </T>
      {points.length === 0 ? (
        <T variant="meta">{empty ?? 'Nothing here'}</T>
      ) : (
        points.map((p) => (
          <View key={p.t} style={s.point}>
            <T variant="body" style={{ flex: 1 }}>
              {p.text}
            </T>
            <TimeChip label={offset(p.t)} onPress={() => onOpen(p.t)} />
          </View>
        ))
      )}
    </Card>
  );
}

const s = StyleSheet.create({
  content: { paddingHorizontal: layout.screenPaddingX, paddingBottom: space.xxxl },
  headerBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  head: { gap: space.sm, marginTop: space.sm, marginBottom: space.xl },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, flexWrap: 'wrap' },
  agreed: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  point: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.sm, padding: space.xl },
});
