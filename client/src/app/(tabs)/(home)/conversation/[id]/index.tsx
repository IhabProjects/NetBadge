import { router, Stack, useLocalSearchParams } from 'expo-router';
import { CalendarDays, Check, FileText, FileX, HandHeart, Send, Target, Trash2, TriangleAlert, UserRound } from 'lucide-react-native';
import { EmptyState } from '@/components/States';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AgentActivity } from '@/components/AgentSteps';
import { Rate } from '@/components/Rate';
import { Card, ListGroup, ListRow, T, TimeChip } from '@/components/ui';
import { isShownAsAgreed } from '@/data/consent';
import { clock, LOW_CONFIDENCE, minutes, offset } from '@/data/format';
import { useStore } from '@/data/store';
import { eventTitle } from '@/data/events';
import type { Contact, Point } from '@/data/types';
import { color, icon, layout, space } from '@/theme';
import { confirmDestructive, haptic } from '@/theme/platform';

/** Summary detail (FR15–FR17): each point links to its transcript time. */
export default function Detail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { get, remove, events } = useStore();
  const c = get(id);
  const ev = c && events.find((e) => e.id === c.eventId);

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

        <ListGroup>
          <ListRow
            icon={<Send size={22} strokeWidth={icon.stroke} color={color.ink} />}
            title="Draft a follow-up"
            subtitle="LinkedIn, email or WhatsApp, with a real detail from this talk"
            chevron
            onPress={() => router.push(`/conversation/${c.id}/followup` as never)}
          />
          <ListRow
            icon={<CalendarDays size={22} strokeWidth={icon.stroke} color={color.ink} />}
            title="Event"
            value={ev ? eventTitle(ev) : 'None'}
            chevron
            onPress={() => router.push(`/conversation/${c.id}/move` as never)}
          />
        </ListGroup>

        {c.contact ? <ContactCard contact={c.contact} onOpen={openAt} /> : null}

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

        <AgentActivity conversationId={c.id} />

        {c.summary.kind === 'points' ? <Rate conversationId={c.id} target="summary" /> : null}
      </ScrollView>
    </>
  );
}

/** Contact card agent output: who, needs, offers, promises. Every line opens its quote in the transcript. */
function ContactCard({ contact: k, onOpen }: { contact: Contact; onOpen: (t: number) => void }) {
  const who = [k.role, k.company].filter(Boolean).join(' · ');
  const rows: { label: string; Icon: typeof Target; items: { text: string; t: number; extra?: string }[] }[] = [
    { label: 'Needs', Icon: Target, items: k.needs },
    { label: 'Offers', Icon: HandHeart, items: k.offers },
    { label: 'Promises', Icon: Check, items: k.promises.map((p) => ({ text: p.text, t: p.t, extra: `${p.by === 'me' ? 'You' : 'They'}${p.due ? ` · ${p.due}` : ''}${p.done ? ' · done' : ''}` })) },
  ].filter((r) => r.items.length);
  if (!k.name && !who && rows.length === 0) return null;
  return (
    <Card style={{ gap: space.md, marginBottom: space.xl }}>
      <View style={s.contactHead}>
        <View style={s.avatar}>
          <UserRound size={20} strokeWidth={1.75} color={color.accent} />
        </View>
        <View style={{ flex: 1 }}>
          <T variant="heading">{k.name || 'Name not said'}</T>
          {who ? <T variant="meta">{who}</T> : null}
        </View>
      </View>
      {rows.map((r) => (
        <View key={r.label} style={{ gap: space.sm }}>
          <View style={s.labelRow}>
            <r.Icon size={14} strokeWidth={1.75} color={color.secondary} />
            <T variant="caption">{r.label}</T>
          </View>
          {r.items.map((it) => (
            <View key={`${r.label}-${it.t}-${it.text}`} style={s.point}>
              <View style={{ flex: 1 }}>
                <T variant="body">{it.text}</T>
                {it.extra ? <T variant="caption">{it.extra}</T> : null}
              </View>
              <TimeChip label={offset(it.t)} onPress={() => onOpen(it.t)} />
            </View>
          ))}
        </View>
      ))}
      {k.email || k.linkedin || k.phone ? <T variant="caption">{[k.email, k.linkedin, k.phone].filter(Boolean).join(' · ')}</T> : null}
    </Card>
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
        points.map((p, i) => (
          <View key={`${p.t}-${i}`} style={s.point}>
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
  contactHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(31,59,92,0.08)', alignItems: 'center', justifyContent: 'center' },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.sm, padding: space.xl },
});
