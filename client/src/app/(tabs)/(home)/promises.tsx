import { router, useFocusEffect } from 'expo-router';
import { Check, ListChecks } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { EmptyState } from '@/components/States';
import { T, TimeChip } from '@/components/ui';
import { api } from '@/data/api';
import { offset } from '@/data/format';
import { useStore } from '@/data/store';
import type { PromiseRow } from '@/data/types';
import { color, layout, radius, space } from '@/theme';
import { haptic, isIOS } from '@/theme/platform';

/** Promises tracker: every "I'll send you…" heard in a conversation, yours first. */
export default function Promises() {
  const { refresh, showToast } = useStore();
  const [rows, setRows] = useState<PromiseRow[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      api
        .promises()
        .then(setRows)
        .catch(() => setRows([]));
    }, []),
  );

  const toggle = async (r: PromiseRow) => {
    haptic.tap();
    setRows((xs) => xs?.map((x) => (x.conversationId === r.conversationId && x.index === r.index ? { ...x, done: !r.done } : x)) ?? null);
    await api.setPromise(r.conversationId, r.index, !r.done).catch(() => showToast({ message: 'Could not save. Try again.' }));
    void refresh();
  };

  if (!rows) return <ActivityIndicator style={{ marginTop: space.xxxl }} color={color.accent} />;
  if (rows.length === 0)
    return <EmptyState Icon={ListChecks} title="No promises yet" body="When someone says they will send, intro or call, NetBadge lists it here with the words they used." />;

  const groups: [string, PromiseRow[]][] = [
    ['You promised', rows.filter((r) => r.by === 'me' && !r.done)],
    ['They promised', rows.filter((r) => r.by === 'them' && !r.done)],
    ['Done', rows.filter((r) => r.done)],
  ].filter(([, xs]) => (xs as PromiseRow[]).length) as [string, PromiseRow[]][];

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content}>
      {groups.map(([title, xs]) => (
        <View key={title} style={{ marginBottom: space.xl }}>
          <T variant="meta" style={s.header}>
            {title}
          </T>
          <View style={s.group}>
            {xs.map((r, i) => (
              <View key={`${r.conversationId}-${r.index}`}>
                {i > 0 ? <View style={s.sep} /> : null}
                <Pressable
                  onPress={() => void toggle(r)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: r.done }}
                  style={({ pressed }) => [s.row, pressed && isIOS && { backgroundColor: color.chip }]}
                >
                  <View style={[s.check, r.done && s.checkOn]}>{r.done ? <Check size={14} strokeWidth={2.5} color={color.onAccent} /> : null}</View>
                  <View style={{ flex: 1, gap: 3 }}>
                    <T variant="body" style={r.done ? s.done : undefined}>
                      {r.text}
                    </T>
                    <T variant="caption" numberOfLines={1}>
                      {[r.who || r.title, r.eventTitle, r.due].filter(Boolean).join(' · ')}
                    </T>
                    <T variant="caption" numberOfLines={2}>
                      “{r.quote}”
                    </T>
                  </View>
                  <TimeChip label={offset(r.t)} onPress={() => router.push(`/conversation/${r.conversationId}/transcript?t=${r.t}`)} />
                </Pressable>
              </View>
            ))}
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  content: { paddingHorizontal: layout.screenPaddingX, paddingTop: space.sm, paddingBottom: space.xxxl },
  header: { marginLeft: space.xs, marginBottom: space.sm, textTransform: 'uppercase', fontSize: 12, letterSpacing: 0.4 },
  group: { backgroundColor: color.surface, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, borderColor: color.borderSubtle, overflow: 'hidden' },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: color.borderSubtle, marginLeft: 52 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  check: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: color.border, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  checkOn: { backgroundColor: color.accent, borderColor: color.accent },
  done: { textDecorationLine: 'line-through', color: color.secondary },
});
