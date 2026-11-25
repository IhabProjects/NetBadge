import { router, useLocalSearchParams } from 'expo-router';
import { ArrowUp, Search, Sparkles } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';

import { ListGroup, ListRow, T } from '@/components/ui';
import { api } from '@/data/api';
import { offset } from '@/data/format';
import type { Answer } from '@/data/types';
import { color, font, icon, layout, radius, space } from '@/theme';
import { haptic, isIOS } from '@/theme/platform';

type Msg = { role: 'user' | 'assistant'; content: string; answer?: Answer };

const SUGGESTIONS = [
  'Who should I follow up with this week?',
  'Who talked about fundraising?',
  'What did I promise to send, and to whom?',
  'Which investors did I meet?',
];

/**
 * Ask NetBadge: an agent that searches your own events and conversations (it chooses its own tool calls)
 * and answers with quotes you can open. It only ever reads your data.
 */
export default function Ask() {
  const { q } = useLocalSearchParams<{ q?: string }>();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const scroll = useRef<{ scrollToEnd: (o?: { animated?: boolean }) => void } | null>(null);
  const asked = useRef<string | null>(null);

  const send = async (text: string) => {
    const question = text.trim();
    if (!question || busy) return;
    haptic.tap();
    setInput('');
    const history = msgs.map((m) => ({ role: m.role, content: m.content }));
    setMsgs((m) => [...m, { role: 'user', content: question }]);
    setBusy(true);
    try {
      const a = await api.ask(question, history);
      setMsgs((m) => [...m, { role: 'assistant', content: a.answer, answer: a }]);
    } catch {
      setMsgs((m) => [...m, { role: 'assistant', content: 'I could not reach NetBadge. Check your connection and try again.' }]);
    } finally {
      setBusy(false);
      setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
    }
  };

  useEffect(() => {
    if (q && asked.current !== q) {
      asked.current = q;
      void send(q);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  return (
    <KeyboardAvoidingView behavior={isIOS ? 'padding' : undefined} style={{ flex: 1 }} keyboardVerticalOffset={90}>
      <ScrollView ref={scroll as never} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content} keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled">
        {msgs.length === 0 ? (
          <>
            <View style={s.intro}>
              <View style={s.introIcon}>
                <Sparkles size={22} strokeWidth={1.75} color={color.accent} />
              </View>
              <T variant="heading">Your second brain for events</T>
              <T variant="meta" style={{ textAlign: 'center' }}>
                Ask about anyone you met. NetBadge searches your conversations and answers with the words people actually said.
              </T>
            </View>
            <ListGroup header="Try">
              {SUGGESTIONS.map((x) => (
                <ListRow key={x} icon={<Search size={20} strokeWidth={icon.stroke} color={color.ink} />} title={x} chevron onPress={() => void send(x)} />
              ))}
            </ListGroup>
          </>
        ) : (
          msgs.map((m, i) => (
            <Animated.View key={i} entering={FadeInUp.duration(220)} style={m.role === 'user' ? s.userBubble : s.botBlock}>
              <T variant="body" color={m.role === 'user' ? color.onAccent : color.ink}>
                {m.content}
              </T>
              {m.answer?.steps.length ? <T variant="caption">{m.answer.steps.join(' · ')}</T> : null}
              {m.answer?.citations.map((c) => (
                <Pressable
                  key={`${c.conversationId}-${c.t}`}
                  onPress={() => router.push(`/conversation/${c.conversationId}/transcript?t=${c.t}`)}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${c.title} at ${offset(c.t)}`}
                  style={({ pressed }) => [s.cite, pressed && isIOS && { opacity: 0.7 }]}
                >
                  <T variant="caption" numberOfLines={2} style={{ flex: 1 }}>
                    “{c.quote}”
                  </T>
                  <T variant="caption" color={color.accent} style={s.citeMeta}>
                    {c.title ? `${c.title} · ` : ''}
                    {offset(c.t)}
                  </T>
                </Pressable>
              ))}
            </Animated.View>
          ))
        )}
        {busy ? (
          <View style={s.thinking}>
            <ActivityIndicator color={color.accent} />
            <T variant="meta">Searching your conversations…</T>
          </View>
        ) : null}
      </ScrollView>
      <View style={s.composer}>
        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder="Ask about people, promises, topics…"
          placeholderTextColor={color.secondary}
          style={s.input}
          multiline
          onSubmitEditing={() => void send(input)}
          submitBehavior="submit"
          returnKeyType="send"
        />
        <Pressable onPress={() => void send(input)} disabled={!input.trim() || busy} accessibilityRole="button" accessibilityLabel="Send" style={[s.sendBtn, (!input.trim() || busy) && { opacity: 0.4 }]}>
          <ArrowUp size={20} strokeWidth={2} color={color.onAccent} />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  content: { paddingHorizontal: layout.screenPaddingX, paddingTop: space.sm, paddingBottom: space.xl, gap: space.md },
  intro: { alignItems: 'center', gap: space.sm, paddingVertical: space.xl, paddingHorizontal: space.lg },
  introIcon: { width: 52, height: 52, borderRadius: 16, backgroundColor: 'rgba(31,59,92,0.08)', alignItems: 'center', justifyContent: 'center', marginBottom: space.xs },
  userBubble: { alignSelf: 'flex-end', maxWidth: '85%', backgroundColor: color.accent, borderRadius: 18, borderBottomRightRadius: 6, paddingHorizontal: space.lg, paddingVertical: space.md },
  botBlock: { alignSelf: 'stretch', backgroundColor: color.surface, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, borderColor: color.borderSubtle, padding: space.lg, gap: space.sm },
  cite: { flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: color.bg, borderRadius: 10, paddingHorizontal: space.md, paddingVertical: space.sm },
  citeMeta: { fontFamily: font.bodyMedium, maxWidth: '45%' },
  thinking: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.xs },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space.sm,
    paddingHorizontal: layout.screenPaddingX,
    paddingVertical: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.borderSubtle,
    backgroundColor: color.bg,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    borderRadius: 22,
    paddingHorizontal: space.lg,
    paddingTop: 12,
    paddingBottom: 12,
    backgroundColor: color.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.border,
    fontFamily: font.body,
    fontSize: 16,
    color: color.ink,
  },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: color.accent, alignItems: 'center', justifyContent: 'center' },
});
