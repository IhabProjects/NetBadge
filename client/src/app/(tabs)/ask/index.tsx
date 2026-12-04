import * as Clipboard from 'expo-clipboard';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { ArrowUp, Check, Copy, History, Quote, RefreshCw, Search, Sparkles, Square, SquarePen, ThumbsDown, ThumbsUp } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { ActivityIndicator, Keyboard, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInUp } from 'react-native-reanimated';

import { Markdown } from '@/components/Markdown';
import { ListGroup, ListRow, T } from '@/components/ui';
import { api } from '@/data/api';
import { streamAsk } from '@/data/askStream';
import { chatTitle, newId, updateMessage, upsertChat, useChats, type Chat, type ChatMsg } from '@/data/chats';
import { offset } from '@/data/format';
import { useStore } from '@/data/store';
import { color, font, icon, layout, space } from '@/theme';
import { haptic, isIOS } from '@/theme/platform';

const SUGGESTIONS = [
  'Who should I follow up with this week?',
  'What did I promise to send, and to whom?',
  'Who talked about fundraising?',
  'Which investors did I meet?',
];

/**
 * Ask NetBadge: a chat with an agent that searches your own events and conversations (it picks its own
 * tool calls) and answers with quotes you can open. Answers stream in; chats stay on this phone.
 */
export default function Ask() {
  const { c: chatParam, q } = useLocalSearchParams<{ c?: string; q?: string }>();
  const chats = useChats();
  const { showToast } = useStore();
  const [chatId, setChatId] = useState<string | null>(chatParam ?? null);
  const chat = chats.find((x) => x.id === chatId) ?? null;
  const messages = useMemo(() => chat?.messages ?? [], [chat]);
  const [input, setInput] = useState('');
  const abort = useRef<AbortController | null>(null);
  const streaming = messages.some((m) => m.status === 'streaming');
  const scroll = useRef<{ scrollToEnd: (o?: { animated?: boolean }) => void } | null>(null);
  const nearBottom = useRef(true);
  const askedQ = useRef<string | null>(null);

  // Open a chat picked in the history list (adjust state when the param changes).
  const [seenParam, setSeenParam] = useState(chatParam);
  if (chatParam !== seenParam) {
    setSeenParam(chatParam);
    if (chatParam) setChatId(chatParam);
  }

  /** Runs the agent for `question` in chat `c`, streaming into a new assistant message. */
  const run = useCallback(
    async (c: Chat, question: string, history: ChatMsg[]) => {
      const msgId = newId();
      upsertChat({ ...c, updatedAt: Date.now(), messages: [...c.messages, { id: msgId, role: 'assistant', content: '', status: 'streaming', steps: [] }] });
      const ac = new AbortController();
      abort.current = ac;
      // Batch text updates so a fast stream does not re-render on every token.
      let pending = '';
      const flush = () => {
        if (!pending) return;
        const add = pending;
        pending = '';
        updateMessage(c.id, msgId, (m) => ({ ...m, content: m.content + add }));
      };
      const timer = setInterval(flush, 60);
      try {
        await streamAsk(
          question,
          history.filter((m) => m.status !== 'error' && m.content).map((m) => ({ role: m.role, content: m.content.slice(0, 4000) })),
          (e) => {
            if (e.type === 'step') updateMessage(c.id, msgId, (m) => ({ ...m, steps: [...(m.steps ?? []), e.label] }));
            else if (e.type === 'delta') pending += e.text;
            else if (e.type === 'done') {
              pending = '';
              updateMessage(c.id, msgId, (m) => ({ ...m, content: e.answer.answer, citations: e.answer.citations, status: 'done' }));
              haptic.tap();
            } else if (e.type === 'error') {
              pending = '';
              updateMessage(c.id, msgId, (m) => ({ ...m, content: e.message, status: 'error' }));
            }
          },
          ac.signal,
        );
        flush();
        updateMessage(c.id, msgId, (m) => (m.status === 'streaming' ? { ...m, status: m.content ? 'done' : 'error', content: m.content || 'No answer came back. Try again.' } : m));
      } catch {
        flush();
        updateMessage(c.id, msgId, (m) =>
          ac.signal.aborted ? { ...m, status: 'stopped' } : { ...m, status: 'error', content: m.content || 'Could not reach NetBadge. Check your connection and try again.' },
        );
      } finally {
        clearInterval(timer);
        if (abort.current === ac) abort.current = null;
      }
    },
    [],
  );

  const send = useCallback(
    async (text: string) => {
      const question = text.trim();
      if (!question || streaming) return;
      haptic.tap();
      setInput('');
      nearBottom.current = true;
      const base: Chat = chat ?? { id: newId(), title: chatTitle(question), createdAt: Date.now(), updatedAt: Date.now(), messages: [] };
      if (!chat) setChatId(base.id);
      const history = base.messages;
      const withUser: Chat = { ...base, updatedAt: Date.now(), messages: [...history, { id: newId(), role: 'user', content: question }] };
      upsertChat(withUser);
      await run(withUser, question, history);
    },
    [chat, streaming, run],
  );

  // "Ask about this event" opens a new chat with the question.
  useEffect(() => {
    if (q && askedQ.current !== q) {
      askedQ.current = q;
      setChatId(null);
      void Promise.resolve().then(() => send(q));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const stop = () => {
    haptic.impact();
    abort.current?.abort();
  };

  const regenerate = async () => {
    if (!chat || streaming) return;
    const lastUser = [...chat.messages].reverse().find((m) => m.role === 'user');
    if (!lastUser) return;
    haptic.tap();
    const idx = chat.messages.lastIndexOf(lastUser);
    const kept: Chat = { ...chat, messages: chat.messages.slice(0, idx + 1) };
    upsertChat(kept);
    await run(kept, lastUser.content, chat.messages.slice(0, idx));
  };

  const newChat = () => {
    haptic.tap();
    abort.current?.abort();
    setChatId(null);
    setInput('');
    router.setParams({ c: undefined, q: undefined });
  };

  const copy = async (m: ChatMsg) => {
    await Clipboard.setStringAsync(m.content);
    haptic.success();
    showToast({ message: 'Copied' });
  };

  const rate = (m: ChatMsg, up: boolean) => {
    if (!chat) return;
    haptic.tap();
    const next = m.feedback === (up ? 'up' : 'down') ? undefined : up ? 'up' : 'down';
    updateMessage(chat.id, m.id, (x) => ({ ...x, feedback: next }));
    if (next) void api.askFeedback(up);
  };

  const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
  const kbPad = useKeyboardPad(scroll);

  return (
    <>
      <Stack.Screen
        options={{
          title: chat ? chat.title : 'Ask',
          headerLargeTitleEnabled: !chat,
          headerLeft: () => (
            <Pressable onPress={() => router.push('/ask/history')} hitSlop={10} style={s.headerBtn} accessibilityRole="button" accessibilityLabel="Chat history">
              <History size={22} strokeWidth={icon.stroke} color={color.accent} />
            </Pressable>
          ),
          headerRight: () => (
            <Pressable onPress={newChat} hitSlop={10} style={s.headerBtn} accessibilityRole="button" accessibilityLabel="New chat" disabled={!chat}>
              <SquarePen size={22} strokeWidth={icon.stroke} color={chat ? color.accent : color.borderSubtle} />
            </Pressable>
          ),
        }}
      />
      <View style={{ flex: 1 }}>
        <ScrollView
          ref={scroll as never}
          style={{ flex: 1 }}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={s.content}
          keyboardDismissMode={isIOS ? 'interactive' : 'on-drag'}
          keyboardShouldPersistTaps="handled"
          onScroll={(e) => {
            const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
            nearBottom.current = contentSize.height - contentOffset.y - layoutMeasurement.height < 120;
          }}
          scrollEventThrottle={64}
          onContentSizeChange={() => nearBottom.current && scroll.current?.scrollToEnd({ animated: true })}
        >
          {messages.length === 0 ? (
            <Animated.View entering={FadeIn}>
              <View style={s.intro}>
                <View style={s.introIcon}>
                  <Sparkles size={22} strokeWidth={1.75} color={color.accent} />
                </View>
                <T variant="heading">Your second brain for events</T>
                <T variant="meta" style={{ textAlign: 'center' }}>
                  Ask about anyone you met. NetBadge searches your conversations and answers with the words people actually said.
                </T>
              </View>
              <ListGroup header="Try" footer="Chats are kept on this phone only.">
                {SUGGESTIONS.map((x) => (
                  <ListRow key={x} icon={<Search size={20} strokeWidth={icon.stroke} color={color.ink} />} title={x} chevron onPress={() => void send(x)} />
                ))}
              </ListGroup>
            </Animated.View>
          ) : (
            messages.map((m) =>
              m.role === 'user' ? (
                <Animated.View key={m.id} entering={FadeInUp.duration(200)} style={s.userBubble}>
                  <T variant="body" color={color.onAccent} selectable>
                    {m.content}
                  </T>
                </Animated.View>
              ) : (
                <AssistantMessage
                  key={m.id}
                  m={m}
                  last={m.id === lastAssistant?.id}
                  onCopy={() => void copy(m)}
                  onRegenerate={() => void regenerate()}
                  onRate={(up) => rate(m, up)}
                />
              ),
            )
          )}
        </ScrollView>

        <View style={[s.composer, { paddingBottom: space.sm + kbPad }]}>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder={chat ? 'Ask a follow-up…' : 'Ask about people, promises, topics…'}
            placeholderTextColor={color.secondary}
            style={s.input}
            multiline
            maxLength={500}
            submitBehavior="newline"
            textAlignVertical="center"
            underlineColorAndroid="transparent"
            autoCapitalize="sentences"
            accessibilityLabel="Message"
            onFocus={() => {
              nearBottom.current = true;
              requestAnimationFrame(() => scroll.current?.scrollToEnd({ animated: true }));
            }}
          />
          {streaming ? (
            <Pressable onPress={stop} accessibilityRole="button" accessibilityLabel="Stop generating" style={[s.sendBtn, { backgroundColor: color.ink }]}>
              <Square size={14} strokeWidth={0} fill={color.onAccent} />
            </Pressable>
          ) : (
            <Pressable onPress={() => void send(input)} disabled={!input.trim()} accessibilityRole="button" accessibilityLabel="Send" style={[s.sendBtn, !input.trim() && { opacity: 0.35 }]}>
              <ArrowUp size={20} strokeWidth={2} color={color.onAccent} />
            </Pressable>
          )}
        </View>
      </View>
    </>
  );
}

/**
 * Lift the composer by the keyboard on iOS. Android already resizes the window
 * (`softwareKeyboardLayoutMode: resize`); extra pad there stacks a second gap.
 */
function useKeyboardPad(scroll: RefObject<{ scrollToEnd: (o?: { animated?: boolean }) => void } | null>) {
  const [pad, setPad] = useState(0);
  useEffect(() => {
    const onShow = (e: { endCoordinates: { height: number } }) => {
      setPad(isIOS ? e.endCoordinates.height : 0);
      requestAnimationFrame(() => scroll.current?.scrollToEnd({ animated: true }));
    };
    const onHide = () => setPad(0);
    const subs = isIOS
      ? [Keyboard.addListener('keyboardWillShow', onShow), Keyboard.addListener('keyboardDidShow', onShow), Keyboard.addListener('keyboardWillHide', onHide)]
      : [Keyboard.addListener('keyboardDidShow', onShow), Keyboard.addListener('keyboardDidHide', onHide)];
    return () => subs.forEach((s) => s.remove());
  }, [scroll]);
  return pad;
}

function Cursor() {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const t = setInterval(() => setOn((x) => !x), 480);
    return () => clearInterval(t);
  }, []);
  return <T style={{ color: on ? color.accent : 'transparent' }}>▍</T>;
}

function AssistantMessage({ m, last, onCopy, onRegenerate, onRate }: { m: ChatMsg; last: boolean; onCopy: () => void; onRegenerate: () => void; onRate: (up: boolean) => void }) {
  const live = m.status === 'streaming';
  const steps = m.steps ?? [];
  return (
    <Animated.View entering={FadeInUp.duration(200)} style={s.botBlock}>
      <View style={s.botHead}>
        <View style={s.botAvatar}>
          <Sparkles size={13} strokeWidth={2} color={color.onAccent} />
        </View>
        <T variant="label">NetBadge</T>
      </View>

      {live && (steps.length || !m.content) ? (
        <View style={s.liveSteps} accessibilityLiveRegion="polite">
          {steps.map((st, i) => (
            <View key={`${i}-${st}`} style={s.thinking}>
              <Check size={14} strokeWidth={2.25} color={color.accent} />
              <T variant="meta" style={{ flex: 1 }}>
                {st}
              </T>
            </View>
          ))}
          {!m.content ? (
            <View style={s.thinking}>
              <ActivityIndicator size="small" color={color.accent} />
              <T variant="meta">{steps.length ? 'Reading what it found…' : 'Planning which tools to use…'}</T>
            </View>
          ) : (
            <View style={s.thinking}>
              <ActivityIndicator size="small" color={color.accent} />
              <T variant="meta">Writing the answer, checking every quote</T>
            </View>
          )}
        </View>
      ) : null}

      {m.content ? (
        m.status === 'error' ? (
          <T variant="body" color={color.secondary}>
            {m.content}
          </T>
        ) : (
          <Markdown text={m.content} tail={live ? <Cursor /> : undefined} />
        )
      ) : null}

      {m.status === 'stopped' ? <T variant="caption">Stopped.</T> : null}

      {!live && steps.length ? (
        <View style={s.stepsRow}>
          <Check size={12} strokeWidth={2.25} color={color.secondary} />
          <T variant="caption" style={{ flex: 1 }} numberOfLines={2}>
            {steps.join(' · ')}
          </T>
        </View>
      ) : null}

      {m.citations?.length ? (
        <View style={{ gap: 6 }}>
          {m.citations.map((c) => (
            <Pressable
              key={`${c.conversationId}-${c.t}`}
              onPress={() => router.push(`/conversation/${c.conversationId}/transcript?t=${c.t}`)}
              accessibilityRole="button"
              accessibilityLabel={`Open ${c.title} at ${offset(c.t)}`}
              style={({ pressed }) => [s.cite, pressed && isIOS && { opacity: 0.7 }]}
            >
              <Quote size={13} strokeWidth={1.75} color={color.secondary} />
              <T variant="caption" numberOfLines={2} style={{ flex: 1 }}>
                {c.quote}
              </T>
              <T variant="caption" color={color.accent} style={s.citeMeta} numberOfLines={1}>
                {c.title ? `${c.title} · ` : ''}
                {offset(c.t)}
              </T>
            </Pressable>
          ))}
        </View>
      ) : null}

      {!live && m.content ? (
        <View style={s.actions}>
          <Action label="Copy" onPress={onCopy} Icon={Copy} />
          {last ? <Action label={m.status === 'error' ? 'Try again' : 'Regenerate'} onPress={onRegenerate} Icon={RefreshCw} /> : null}
          {m.status === 'done' ? (
            <>
              <Action label="Good answer" onPress={() => onRate(true)} Icon={ThumbsUp} active={m.feedback === 'up'} />
              <Action label="Bad answer" onPress={() => onRate(false)} Icon={ThumbsDown} active={m.feedback === 'down'} />
            </>
          ) : null}
        </View>
      ) : null}
    </Animated.View>
  );
}

function Action({ label, onPress, Icon, active }: { label: string; onPress: () => void; Icon: typeof Copy; active?: boolean }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!active }} style={({ pressed }) => [s.action, active && s.actionOn, pressed && { opacity: 0.6 }]}>
      <Icon size={16} strokeWidth={1.75} color={active ? color.accent : color.secondary} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  content: { paddingHorizontal: layout.screenPaddingX, paddingTop: space.sm, paddingBottom: space.xl, gap: space.lg },
  headerBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  intro: { alignItems: 'center', gap: space.sm, paddingVertical: space.xl, paddingHorizontal: space.lg },
  introIcon: { width: 52, height: 52, borderRadius: 16, backgroundColor: 'rgba(31,59,92,0.08)', alignItems: 'center', justifyContent: 'center', marginBottom: space.xs },
  userBubble: { alignSelf: 'flex-end', maxWidth: '85%', backgroundColor: color.accent, borderRadius: 18, borderBottomRightRadius: 6, paddingHorizontal: space.lg, paddingVertical: space.md },
  botBlock: { alignSelf: 'stretch', gap: space.sm },
  botHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  botAvatar: { width: 22, height: 22, borderRadius: 11, backgroundColor: color.accent, alignItems: 'center', justifyContent: 'center' },
  thinking: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 2 },
  stepsRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveSteps: { gap: 6 },
  cite: { flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: color.surface, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: color.borderSubtle, paddingHorizontal: space.md, paddingVertical: space.sm },
  citeMeta: { fontFamily: font.bodyMedium, maxWidth: '42%' },
  actions: { flexDirection: 'row', gap: space.xs, marginTop: -2 },
  action: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  actionOn: { backgroundColor: 'rgba(31,59,92,0.10)' },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space.sm,
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space.sm,
    paddingBottom: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.borderSubtle,
    backgroundColor: color.bg,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 132,
    borderRadius: 22,
    paddingHorizontal: space.lg,
    paddingTop: 11,
    paddingBottom: 11,
    backgroundColor: color.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.border,
    fontFamily: font.body,
    fontSize: 16,
    lineHeight: 22,
    color: color.ink,
    includeFontPadding: false,
  },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: color.accent, alignItems: 'center', justifyContent: 'center' },
});

