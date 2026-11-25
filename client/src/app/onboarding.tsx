import * as DocumentPicker from 'expo-document-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, Check, FileText, Link2, ShieldCheck, Sparkles, Trash2, X } from 'lucide-react-native';
import { ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import {
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInLeft,
  FadeInRight,
  useAnimatedStyle,
  useReducedMotion,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BadgeArt } from '@/components/BadgeArt';
import { GOAL_OPTIONS, INDUSTRY_OPTIONS, OptionList, TileGrid, TOPIC_OPTIONS } from '@/components/Options';
import { Button, T } from '@/components/ui';
import {
  initials,
  nameFromLinkedIn,
  normalizeLinkedIn,
  type Profile,
  useProfile,
} from '@/data/profile';
import { color, font, layout, radius, space } from '@/theme';
import { haptic } from '@/theme/platform';

const STEPS = ['welcome', 'you', 'industry', 'goals', 'topics', 'consent'] as const;
type Step = (typeof STEPS)[number];
const MAX_PICK = 3;
const MAX_TOPICS = 5;

export default function Onboarding() {
  const { edit, step: stepParam, demo } = useLocalSearchParams<{ edit?: string; step?: string; demo?: string }>();
  const editing = edit === '1';
  const insets = useSafeAreaInsets();
  const { profile, update } = useProfile();
  const [i, setI] = useState(stepParam ? Math.min(Number(stepParam) || 0, STEPS.length - 1) : editing ? 1 : 0);

  // Deep link ?step=N while mounted: adjust state during render (no effect needed).
  const [prevStepParam, setPrevStepParam] = useState(stepParam);
  if (stepParam !== prevStepParam) {
    setPrevStepParam(stepParam);
    if (stepParam !== undefined) setI(Math.min(Number(stepParam) || 0, STEPS.length - 1));
  }

  // Dev only: netbadge://onboarding?demo=1 fills a demo founder profile (for demos and screenshots).
  useEffect(() => {
    if (!__DEV__ || demo !== '1') return;
    update({
      name: 'Mahmoud Tatari',
      headline: 'Founder, B2B payments',
      linkedinUrl: 'https://www.linkedin.com/in/mahmoud-tatari',
      industries: ['Fintech', 'SaaS'],
      goals: ['Meet investors', 'Find customers'],
      topics: ['Payments', 'Go-to-market'],
      consentPledge: true,
      onboarded: true,
    });
    router.replace('/');
  }, [demo, update]);
  const [draft, setDraft] = useState<Profile>(profile);
  const step: Step = STEPS[i];
  const [dir, setDir] = useState<1 | -1>(1);
  const reduceMotion = useReducedMotion();
  const go = useCallback(
    (n: number) => {
      setDir(n > i ? 1 : -1);
      setI(n);
    },
    [i],
  );
  const set = (patch: Partial<Profile>) => setDraft((d) => ({ ...d, ...patch }));

  const back = () => {
    if (i === 0 || (editing && i === 1)) return editing ? router.back() : undefined;
    haptic.tap();
    go(i - 1);
  };

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (i > (editing ? 1 : 0)) {
        go(i - 1);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [i, editing, go]);

  const next = () => {
    update(draft);
    if (i < STEPS.length - 1) return go(i + 1);
    haptic.success();
    update({ ...draft, onboarded: true });
    if (editing) router.back();
    else router.replace('/');
  };

  const linkedinOk = !draft.linkedinUrl || normalizeLinkedIn(draft.linkedinUrl) !== null;
  const canContinue: Record<Step, boolean> = {
    welcome: true,
    you: draft.name.trim().length >= 2 && linkedinOk,
    industry: draft.industries.length > 0,
    goals: draft.goals.length > 0,
    topics: true,
    consent: draft.consentPledge,
  };

  const cta: Record<Step, string> = {
    welcome: 'Get started',
    you: 'Continue',
    industry: 'Continue',
    goals: 'Continue',
    topics: draft.topics.length ? 'Continue' : 'Skip for now',
    consent: editing ? 'Save' : 'Start using NetBadge',
  };

  const picked =
    step === 'industry'
      ? { count: draft.industries.length, max: MAX_PICK, hint: `Pick up to ${MAX_PICK}` }
      : step === 'goals'
        ? { count: draft.goals.length, max: MAX_PICK, hint: `Pick up to ${MAX_PICK}` }
        : step === 'topics'
          ? { count: draft.topics.length, max: MAX_TOPICS, hint: `Optional · up to ${MAX_TOPICS}` }
          : null;

  return (
    <KeyboardAvoidingView
      style={[s.root, { paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {step !== 'welcome' ? (
        <View style={s.topBar}>
          <Pressable onPress={back} hitSlop={12} accessibilityRole="button" accessibilityLabel={editing && i === 1 ? 'Close' : 'Back'} style={s.iconBtn}>
            {editing && i === 1 ? <X size={24} strokeWidth={1.75} color={color.ink} /> : <ArrowLeft size={24} strokeWidth={1.75} color={color.ink} />}
          </Pressable>
          <Progress index={i} total={STEPS.length - 1} />
          <View style={s.iconBtn} />
        </View>
      ) : null}

      <Animated.View
        key={step}
        entering={
          reduceMotion
            ? FadeIn.duration(120)
            : (dir === 1 ? FadeInRight : FadeInLeft).duration(260).easing(Easing.out(Easing.cubic)).withInitialValues({ opacity: 0, transform: [{ translateX: dir * 24 }] })
        }
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={[s.body, step === 'welcome' && { flexGrow: 1 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {step === 'welcome' && <Welcome />}
          {step === 'you' && <You draft={draft} set={set} />}
          {step === 'industry' && (
            <>
              <Header step={i} title="Which industry are you in?" subtitle="We highlight conversations from your space first." />
              <TileGrid options={INDUSTRY_OPTIONS} value={draft.industries} max={MAX_PICK} onChange={(industries) => set({ industries })} />
            </>
          )}
          {step === 'goals' && (
            <>
              <Header step={i} title="What do you want from events?" subtitle="Follow-ups that serve these goals rise to the top of your home screen." />
              <OptionList options={GOAL_OPTIONS} value={draft.goals} max={MAX_PICK} onChange={(goals) => set({ goals })} />
            </>
          )}
          {step === 'topics' && (
            <>
              <Header step={i} title="Topics you care about" subtitle="Optional. We tag each conversation with what it was about." />
              <TileGrid compact options={TOPIC_OPTIONS} value={draft.topics} max={MAX_TOPICS} onChange={(topics) => set({ topics })} />
            </>
          )}
          {step === 'consent' && <Consent value={draft.consentPledge} onChange={(consentPledge) => set({ consentPledge })} />}
        </ScrollView>
      </Animated.View>

      <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, space.lg) }]}>
        {picked ? (
          <View style={s.counterRow}>
            <T variant="meta">{picked.hint}</T>
            <View style={s.dots}>
              {Array.from({ length: picked.max }, (_, n) => (
                <View key={n} style={[s.dot, n < picked.count && { backgroundColor: color.accent }]} />
              ))}
            </View>
          </View>
        ) : null}
        <Button label={cta[step]} onPress={next} disabled={!canContinue[step]} />
        {step === 'welcome' ? (
          <T variant="caption" style={{ textAlign: 'center' }}>
            Takes about a minute. You can change everything later.
          </T>
        ) : null}
      </View>
    </KeyboardAvoidingView>
  );
}

/* ---------------- steps ---------------- */

function Welcome() {
  return (
    <View style={s.welcome}>
      <Animated.View entering={FadeIn.duration(400)} style={s.welcomeArt}>
        <BadgeArt width={200} />
      </Animated.View>
      <View style={{ gap: space.md }}>
        <T variant="display" style={s.hero} accessibilityRole="header">
          Connect better,{'\n'}remember more.
        </T>
        <T variant="body" color={color.secondary}>
          NetBadge remembers your event conversations, only when everyone agrees.
        </T>
      </View>
      <View style={{ gap: space.lg, marginTop: space.xl }}>
        <Value icon={<ShieldCheck size={20} strokeWidth={1.75} color={color.accent} />} text="Records only after every person says yes" />
        <Value icon={<Sparkles size={20} strokeWidth={1.75} color={color.accent} />} text="A short summary of who, what and what's next" />
        <Value icon={<Trash2 size={20} strokeWidth={1.75} color={color.accent} />} text="Delete anything in two taps, everywhere" />
      </View>
    </View>
  );
}

function Value({ icon, text }: { icon: ReactNode; text: string }) {
  return (
    <View style={s.valueRow}>
      <View style={s.valueIcon}>{icon}</View>
      <T variant="body" style={{ flex: 1 }}>
        {text}
      </T>
    </View>
  );
}

function You({ draft, set }: { draft: Profile; set: (p: Partial<Profile>) => void }) {
  const [touched, setTouched] = useState(false);
  const url = normalizeLinkedIn(draft.linkedinUrl);
  const invalid = touched && !!draft.linkedinUrl && !url;

  const onUrl = (v: string) => {
    const n = normalizeLinkedIn(v);
    const suggestion = n ? nameFromLinkedIn(n) : '';
    set({ linkedinUrl: v, ...(n && !draft.name && suggestion ? { name: suggestion } : {}) });
  };

  const pickPdf = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true });
    if (r.canceled || !r.assets?.[0]) return;
    const a = r.assets[0];
    haptic.success();
    set({ linkedinPdf: { name: a.name, uri: a.uri, size: a.size ?? undefined } });
  };

  return (
    <View>
      <Header step={1} title="Tell us about you" subtitle="Paste your LinkedIn so the people you meet can find you later." />
      <Preview draft={draft} url={url} />

      <Field label="LinkedIn profile" error={invalid ? 'Use your profile link, like linkedin.com/in/your-name' : undefined}>
        <View style={[s.inputWrap, invalid && { borderColor: color.ink }]}>
          <Link2 size={18} strokeWidth={1.75} color={color.slate} />
          <TextInput
            value={draft.linkedinUrl}
            onChangeText={onUrl}
            onBlur={() => setTouched(true)}
            placeholder="linkedin.com/in/your-name"
            placeholderTextColor={color.slate}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            textContentType="URL"
            returnKeyType="next"
            style={s.input}
            accessibilityLabel="LinkedIn profile link"
          />
          {url ? <Check size={18} strokeWidth={2.25} color={color.accent} accessibilityLabel="Valid link" /> : null}
        </View>
      </Field>

      <Field label="Full name">
        <TextInput
          value={draft.name}
          onChangeText={(name) => set({ name })}
          placeholder="Your name"
          placeholderTextColor={color.slate}
          autoComplete="name"
          textContentType="name"
          style={[s.inputWrap, s.input]}
          accessibilityLabel="Full name"
        />
      </Field>

      <Field label="Headline" hint="Optional">
        <TextInput
          value={draft.headline}
          onChangeText={(headline) => set({ headline })}
          placeholder="Founder, payments startup"
          placeholderTextColor={color.slate}
          style={[s.inputWrap, s.input]}
          accessibilityLabel="Headline"
        />
      </Field>

      <View style={s.pdfCard}>
        {draft.linkedinPdf ? (
          <View style={s.pdfRow}>
            <View style={s.pdfIcon}>
              <FileText size={20} strokeWidth={1.75} color={color.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <T variant="body" numberOfLines={1}>
                {draft.linkedinPdf.name}
              </T>
              <T variant="caption">
                {draft.linkedinPdf.size ? `${Math.round(draft.linkedinPdf.size / 1024)} KB · ` : ''}We read your roles and skills when you are online.
              </T>
            </View>
            <Pressable onPress={() => set({ linkedinPdf: null })} hitSlop={10} accessibilityRole="button" accessibilityLabel="Remove PDF">
              <X size={20} strokeWidth={1.75} color={color.slate} />
            </Pressable>
          </View>
        ) : (
          <>
            <T variant="heading" style={{ fontSize: 16 }}>
              Import your LinkedIn PDF
            </T>
            <T variant="meta">
              On LinkedIn, open your profile, tap More, then Save to PDF. We fill your role, company and skills from it.
            </T>
            <Button kind="secondary" label="Choose PDF" icon={<FileText size={18} strokeWidth={1.75} color={color.ink} />} onPress={pickPdf} style={{ marginTop: space.sm }} />
          </>
        )}
      </View>
    </View>
  );
}

function Consent({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  const rules = useMemo(
    () => [
      'The badge announces the recording out loud.',
      'It keeps a conversation only if every person says yes.',
      'A no, or silence, deletes it on the spot.',
    ],
    [],
  );
  return (
    <View>
      <Header step={5} title="One promise" subtitle="Moroccan Law 09-08 protects the people you talk to. NetBadge is built around their yes." />
      <View style={s.rules}>
        {rules.map((r, n) => (
          <View key={r} style={s.ruleRow}>
            <View style={s.ruleNum}>
              <T variant="label" color={color.accent}>
                {n + 1}
              </T>
            </View>
            <T variant="body" style={{ flex: 1 }}>
              {r}
            </T>
          </View>
        ))}
      </View>
      <Pressable
        onPress={() => {
          haptic.tap();
          onChange(!value);
        }}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: value }}
        style={[s.pledge, value && { borderColor: color.accent }]}
      >
        <View style={[s.box, value && s.boxOn]}>{value ? <Check size={16} strokeWidth={2.5} color={color.onAccent} /> : null}</View>
        <T variant="body" style={{ flex: 1 }}>
          I will make sure everyone hears the announcement before we talk.
        </T>
      </Pressable>
    </View>
  );
}

/* ---------------- bits ---------------- */

function Preview({ draft, url }: { draft: Profile; url: string | null }) {
  return (
    <View style={s.preview} accessible accessibilityLabel={`Preview: ${draft.name || 'your name'}, ${draft.headline || 'your headline'}`}>
      <View style={s.avatar}>
        <T style={s.avatarText}>{initials(draft.name)}</T>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="label" style={{ fontSize: 16 }} color={draft.name ? color.ink : color.slate} numberOfLines={1}>
          {draft.name || 'Your name'}
        </T>
        <T variant="caption" numberOfLines={1}>
          {draft.headline || 'Your headline'}
        </T>
        <T variant="caption" color={url ? color.accent : color.slate} numberOfLines={1}>
          {url ? url.replace('https://www.', '') : 'linkedin.com/in/…'}
        </T>
      </View>
      <T variant="caption" style={s.previewTag}>
        Preview
      </T>
    </View>
  );
}

function Header({ step, title, subtitle }: { step?: number; title: string; subtitle: string }) {
  return (
    <View style={{ gap: space.sm, marginBottom: space.xl }}>
      {step ? (
        <T variant="caption" color={color.accent} style={s.eyebrow}>
          Step {step} of {STEPS.length - 1}
        </T>
      ) : null}
      <T variant="title" style={s.stepTitle} accessibilityRole="header">
        {title}
      </T>
      <T variant="body" color={color.secondary}>
        {subtitle}
      </T>
    </View>
  );
}

function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <View style={{ marginBottom: space.lg, gap: space.sm }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <T variant="label">{label}</T>
        {hint ? <T variant="caption">{hint}</T> : null}
      </View>
      {children}
      {error ? (
        <T variant="caption" color={color.ink} accessibilityLiveRegion="polite">
          {error}
        </T>
      ) : null}
    </View>
  );
}

function Progress({ index, total }: { index: number; total: number }) {
  return (
    <View style={s.progress} accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: total, now: index }}>
      {Array.from({ length: total }, (_, n) => (
        <Segment key={n} filled={n < index} />
      ))}
    </View>
  );
}

function Segment({ filled }: { filled: boolean }) {
  const fill = useAnimatedStyle(() => ({
    width: withTiming(filled ? '100%' : '0%', { duration: 320, easing: Easing.out(Easing.cubic) }),
  }));
  return (
    <View style={s.seg}>
      <Animated.View style={[s.segFill, fill]} />
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg },
  topBar: { height: 52, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.sm },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  progress: { flex: 1, flexDirection: 'row', gap: 6, paddingHorizontal: space.sm },
  seg: { flex: 1, height: 4, borderRadius: 2, backgroundColor: color.borderSubtle, overflow: 'hidden' },
  segFill: { height: 4, borderRadius: 2, backgroundColor: color.accent },
  body: { paddingHorizontal: layout.screenPaddingX + space.xs, paddingTop: space.lg, paddingBottom: space.xl },
  footer: { paddingHorizontal: layout.screenPaddingX + space.xs, paddingTop: space.md, gap: space.md },
  welcome: { flex: 1, justifyContent: 'center', paddingTop: space.xxxl },
  welcomeArt: { alignItems: 'center', marginBottom: space.xxl },
  hero: { fontSize: 38, lineHeight: 44, letterSpacing: -0.8 },
  stepTitle: { fontSize: 28, lineHeight: 34, letterSpacing: -0.4 },
  eyebrow: { fontFamily: font.bodyMedium, textTransform: 'uppercase', letterSpacing: 0.6 },
  counterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dots: { flexDirection: 'row', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.borderSubtle },
  preview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    marginBottom: space.xl,
    borderRadius: radius.card + 2,
    backgroundColor: color.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.borderSubtle,
  },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: color.accent, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: font.display, fontSize: 19, lineHeight: 24, color: color.onAccent },
  previewTag: { position: 'absolute', top: space.sm, right: space.md, textTransform: 'uppercase', letterSpacing: 0.5, fontSize: 10 },
  valueRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  valueIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(31,59,92,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 52,
    paddingHorizontal: space.lg,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: color.borderSubtle,
    backgroundColor: color.surface,
  },
  input: { flex: 1, fontFamily: font.body, fontSize: 16, color: color.ink, paddingVertical: space.md },
  pdfCard: {
    marginTop: space.sm,
    padding: space.lg,
    gap: space.xs,
    borderRadius: radius.card,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: color.slate,
  },
  pdfRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  pdfIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: 'rgba(31,59,92,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  rules: { gap: space.lg, marginBottom: space.xl },
  ruleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  ruleNum: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: color.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pledge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.card,
    borderWidth: 1.5,
    borderColor: color.borderSubtle,
    backgroundColor: color.surface,
  },
  box: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: color.slate,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: color.accent, borderColor: color.accent },
});
