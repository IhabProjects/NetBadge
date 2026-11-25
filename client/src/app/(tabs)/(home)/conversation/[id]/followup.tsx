import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { Mail, MessageCircle, Quote, RefreshCw, Send } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Linking, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Button, Card, T, TimeChip } from '@/components/ui';
import { api } from '@/data/api';
import { isShownAsAgreed } from '@/data/consent';
import { offset } from '@/data/format';
import { useStore } from '@/data/store';
import type { Channel, Draft } from '@/data/types';
import { color, font, layout, radius, space } from '@/theme';
import { haptic, isIOS } from '@/theme/platform';

const CHANNELS: { key: Channel; label: string }[] = [
  { key: 'linkedin', label: 'LinkedIn' },
  { key: 'email', label: 'Email' },
  { key: 'whatsapp', label: 'WhatsApp' },
];
const LIMIT: Record<Channel, number> = { linkedin: 300, whatsapp: 600, email: 1200 };

/** Follow-up drafter (PRD N5): edit and send in under a minute. The detail it mentions is a real quote. */
export default function FollowUp() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { get, showToast } = useStore();
  const c = get(id);
  const contact = c && isShownAsAgreed(c) ? c.contact : null;
  const [channel, setChannel] = useState<Channel>('linkedin');
  const [lang, setLang] = useState<'en' | 'fr'>('en');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [text, setText] = useState('');
  const [subject, setSubject] = useState('');
  const [busy, setBusy] = useState(true);
  const [nonce, setNonce] = useState(0);

  // Draft on open, and again when the channel, language or "another version" changes.
  useEffect(() => {
    let alive = true;
    api
      .draft(id, channel, lang)
      .then((d) => {
        if (!alive) return;
        setDraft(d);
        setText(d.text);
        setSubject(d.subject);
      })
      .catch(() => alive && showToast({ message: 'Could not draft right now. Try again.' }))
      .finally(() => alive && setBusy(false));
    return () => {
      alive = false;
    };
  }, [id, channel, lang, nonce, showToast]);

  const rewrite = (ch: Channel = channel, lg: 'en' | 'fr' = lang) => {
    setBusy(true);
    if (ch !== channel) setChannel(ch);
    else if (lg !== lang) setLang(lg);
    else setNonce((n) => n + 1);
  };

  const send = async () => {
    haptic.impact();
    const edited = !!draft && (text !== draft.text || subject !== draft.subject);
    if (channel === 'email') {
      const to = contact?.email ?? '';
      await Linking.openURL(`mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`).catch(() => undefined);
    } else if (channel === 'whatsapp') {
      const phone = (contact?.phone ?? '').replace(/[^\d]/g, '');
      await Linking.openURL(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`).catch(() => undefined);
    } else {
      await Clipboard.setStringAsync(text);
      showToast({ message: 'Note copied. Paste it in your LinkedIn invitation.' });
      const target = contact?.linkedin
        ? contact.linkedin.startsWith('http')
          ? contact.linkedin
          : `https://www.linkedin.com/in/${contact.linkedin.replace(/^.*in\//, '')}`
        : `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent([contact?.name, contact?.company].filter(Boolean).join(' '))}`;
      await Linking.openURL(target).catch(() => undefined);
    }
    void api.sent(id, channel, edited).catch(() => undefined);
  };

  const over = text.length > LIMIT[channel];

  return (
    <KeyboardAvoidingView behavior={isIOS ? 'padding' : undefined} style={{ flex: 1 }} keyboardVerticalOffset={100}>
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <T variant="meta" style={{ marginBottom: space.md }}>
          To {contact?.name || (c && isShownAsAgreed(c) ? c.title : 'this contact')}
          {contact?.company ? ` · ${contact.company}` : ''}
        </T>

        <Segmented value={channel} options={CHANNELS} onChange={(v) => rewrite(v, lang)} />
        <View style={{ height: space.sm }} />
        <Segmented
          value={lang}
          options={[
            { key: 'en', label: 'English' },
            { key: 'fr', label: 'Français' },
          ]}
          onChange={(v) => rewrite(channel, v)}
        />

        <Card style={s.editor}>
          {busy ? (
            <View style={s.writing}>
              <ActivityIndicator color={color.accent} />
              <T variant="meta">Writing with a detail from your conversation…</T>
            </View>
          ) : (
            <>
              {channel === 'email' ? (
                <>
                  <TextInput value={subject} onChangeText={setSubject} style={s.subject} placeholder="Subject" placeholderTextColor={color.secondary} />
                  <View style={s.rule} />
                </>
              ) : null}
              <TextInput value={text} onChangeText={setText} multiline style={s.body} textAlignVertical="top" accessibilityLabel="Message" />
              <T variant="caption" color={over ? color.ink : color.secondary} style={{ alignSelf: 'flex-end' }}>
                {text.length} / {LIMIT[channel]}
                {over ? ' · too long for ' + CHANNELS.find((x) => x.key === channel)!.label : ''}
              </T>
            </>
          )}
        </Card>

        {draft?.detailQuote && !busy ? (
          <View style={s.basis}>
            <Quote size={14} strokeWidth={1.75} color={color.secondary} />
            <T variant="caption" style={{ flex: 1 }}>
              Based on what they said: “{draft.detailQuote}”
            </T>
            <TimeChip label={offset(draft.t)} onPress={() => router.push(`/conversation/${id}/transcript?t=${draft.t}`)} />
          </View>
        ) : null}

        <Button
          label={channel === 'linkedin' ? 'Copy and open LinkedIn' : channel === 'email' ? 'Open in Mail' : 'Open WhatsApp'}
          icon={channel === 'email' ? <Mail size={18} strokeWidth={1.75} color={color.onAccent} /> : channel === 'whatsapp' ? <MessageCircle size={18} strokeWidth={1.75} color={color.onAccent} /> : <Send size={18} strokeWidth={1.75} color={color.onAccent} />}
          onPress={() => void send()}
          disabled={busy || !text.trim()}
          style={{ marginTop: space.lg }}
        />
        <Button kind="secondary" label="Write another version" icon={<RefreshCw size={16} strokeWidth={1.75} color={color.ink} />} onPress={() => rewrite()} disabled={busy} style={{ marginTop: space.sm }} />
        <T variant="caption" style={{ textAlign: 'center', marginTop: space.md }}>
          You always send it yourself. NetBadge never posts for you.
        </T>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Segmented<K extends string>({ value, options, onChange }: { value: K; options: { key: K; label: string }[]; onChange: (k: K) => void }) {
  return (
    <View style={s.seg} accessibilityRole="tablist">
      {options.map((o) => (
        <Pressable
          key={o.key}
          onPress={() => {
            haptic.tap();
            onChange(o.key);
          }}
          accessibilityRole="tab"
          accessibilityState={{ selected: value === o.key }}
          style={[s.segItem, value === o.key && s.segOn]}
        >
          <T variant="label" color={value === o.key ? color.ink : color.secondary}>
            {o.label}
          </T>
        </Pressable>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  content: { paddingHorizontal: layout.screenPaddingX, paddingTop: space.sm, paddingBottom: space.xxxl },
  seg: { flexDirection: 'row', backgroundColor: color.chip, borderRadius: 10, padding: 2 },
  segItem: { flex: 1, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: color.surface, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  editor: { marginTop: space.lg, gap: space.sm, minHeight: 200 },
  writing: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.sm, minHeight: 170 },
  subject: { fontFamily: font.bodyMedium, fontSize: 16, color: color.ink, paddingVertical: space.xs },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: color.borderSubtle },
  body: { fontFamily: font.body, fontSize: 16, lineHeight: 23, color: color.ink, minHeight: 150 },
  basis: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.md, paddingHorizontal: space.xs, borderRadius: radius.card },
});
