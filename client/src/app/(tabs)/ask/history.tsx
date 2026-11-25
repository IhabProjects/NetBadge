import { router } from 'expo-router';
import { MessageSquare, SquarePen, Trash2 } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { FadeOut, LinearTransition } from 'react-native-reanimated';

import { EmptyState } from '@/components/States';
import { ListGroup, ListRow, T } from '@/components/ui';
import { clearChats, removeChat, useChats, type Chat } from '@/data/chats';
import { color, font, icon, layout, radius, space } from '@/theme';
import { confirmDestructive, haptic, isIOS } from '@/theme/platform';

const DAY = 86_400_000;

/** Chat history (on this phone only): grouped by recency, swipe to delete. */
export default function ChatHistory() {
  const chats = useChats();

  const groups: [string, Chat[]][] = (() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const today = start.getTime();
    const g = new Map<string, Chat[]>();
    for (const c of chats) {
      const k = c.updatedAt >= today ? 'Today' : c.updatedAt >= today - DAY ? 'Yesterday' : c.updatedAt >= today - 7 * DAY ? 'Previous 7 days' : 'Older';
      g.set(k, [...(g.get(k) ?? []), c]);
    }
    return [...g];
  })();

  const open = (id: string) => {
    haptic.tap();
    router.dismissTo(`/ask?c=${id}` as never);
  };

  const clearAll = async () => {
    const ok = await confirmDestructive({ title: 'Delete all chats?', message: 'They are removed from this phone. Your conversations are not touched.', action: 'Delete all' });
    if (ok) clearChats();
  };

  if (chats.length === 0) {
    return (
      <EmptyState Icon={MessageSquare} title="No chats yet" body="Ask NetBadge about the people you met. Your chats stay on this phone." action={{ label: 'Start a chat', onPress: () => router.back() }} />
    );
  }

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content}>
      <ListGroup>
        <ListRow icon={<SquarePen size={22} strokeWidth={icon.stroke} color={color.ink} />} title="New chat" chevron onPress={() => router.dismissTo('/ask' as never)} />
      </ListGroup>
      {groups.map(([title, items]) => (
        <View key={title} style={{ marginBottom: space.xl }}>
          <T variant="meta" style={s.header}>
            {title}
          </T>
          <View style={s.group}>
            {items.map((c, i) => {
              const last = [...c.messages].reverse().find((m) => m.role === 'assistant' && m.content);
              return (
                <Animated.View key={c.id} exiting={FadeOut.duration(160)} layout={LinearTransition.duration(200)}>
                  {i > 0 ? <View style={s.sep} /> : null}
                  <ReanimatedSwipeable
                    friction={1.6}
                    rightThreshold={56}
                    overshootRight={false}
                    renderRightActions={() => (
                      <Pressable
                        onPress={() => {
                          haptic.impact();
                          removeChat(c.id);
                        }}
                        style={s.swipe}
                        accessibilityRole="button"
                        accessibilityLabel="Delete chat"
                      >
                        <Trash2 size={20} strokeWidth={1.75} color={color.onAccent} />
                        <T variant="caption" color={color.onAccent} style={{ fontFamily: font.bodyMedium }}>
                          Delete
                        </T>
                      </Pressable>
                    )}
                  >
                    <Pressable onPress={() => open(c.id)} style={({ pressed }) => [s.row, pressed && isIOS && { backgroundColor: color.chip }]} accessibilityRole="button">
                      <View style={{ flex: 1, gap: 2 }}>
                        <View style={s.titleRow}>
                          <T variant="body" style={s.title} numberOfLines={1}>
                            {c.title}
                          </T>
                          <T variant="caption">{new Date(c.updatedAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</T>
                        </View>
                        {last ? (
                          <T variant="meta" numberOfLines={1}>
                            {last.content.replace(/\s+/g, ' ')}
                          </T>
                        ) : null}
                      </View>
                    </Pressable>
                  </ReanimatedSwipeable>
                </Animated.View>
              );
            })}
          </View>
        </View>
      ))}
      <ListGroup footer="Chats are stored on this phone only.">
        <ListRow icon={<Trash2 size={22} strokeWidth={icon.stroke} color={color.ink} />} title="Delete all chats" onPress={() => void clearAll()} />
      </ListGroup>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  content: { paddingHorizontal: layout.screenPaddingX, paddingTop: space.sm, paddingBottom: space.xxxl },
  header: { marginLeft: space.xs, marginBottom: space.sm, textTransform: 'uppercase', fontSize: 12, letterSpacing: 0.4 },
  group: { backgroundColor: color.surface, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, borderColor: color.borderSubtle, overflow: 'hidden' },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: color.borderSubtle, marginLeft: space.lg },
  row: { paddingHorizontal: space.lg, paddingVertical: space.md, backgroundColor: color.surface },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  title: { flex: 1, fontFamily: font.bodyMedium },
  swipe: { width: 84, backgroundColor: color.ink, alignItems: 'center', justifyContent: 'center', gap: 4 },
});
