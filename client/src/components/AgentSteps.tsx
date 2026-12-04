/**
 * Agent timeline: every step NetBadge's agents take on a recording, as it happens.
 * Each row names the agent, what it is doing, the outcome (counts and rules only, never content),
 * the model or engine it used, and how long it took. Queued rows show what comes next.
 */
import { AudioLines, Check, ChevronDown, Contact, FolderOpen, Inbox, ListChecks, ShieldCheck, Smartphone, Trash2, Workflow, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { T } from '@/components/ui';
import { api } from '@/data/api';
import type { AgentName, AgentStep } from '@/data/types';
import { color, font, radius, space } from '@/theme';

export const AGENTS: Record<AgentName, { name: string; Icon: typeof Check; role: string }> = {
  device: { name: 'This phone', Icon: Smartphone, role: 'Keeps the recording until the server has it' },
  intake: { name: 'Intake', Icon: Inbox, role: 'Receives and verifies the upload' },
  consent: { name: 'Consent agent', Icon: ShieldCheck, role: 'Checks that every voice said yes' },
  librarian: { name: 'Librarian', Icon: FolderOpen, role: 'Files it under the right event' },
  transcriber: { name: 'Transcriber', Icon: AudioLines, role: 'Writes the full transcript' },
  privacy: { name: 'Privacy guard', Icon: Trash2, role: 'Deletes the audio' },
  summarizer: { name: 'Summarizer', Icon: ListChecks, role: 'Writes the summary and checks every point' },
  contact: { name: 'Contact agent', Icon: Contact, role: 'Builds the contact card: needs, offers, promises' },
};

const AGREED_PLAN: AgentName[] = ['consent', 'librarian', 'transcriber', 'privacy', 'summarizer', 'contact'];
const DECLINED_PLAN: AgentName[] = ['consent', 'privacy', 'librarian'];

/** Steps still to come, from the agents not yet seen in `steps` (pipeline order, server/src/pipeline/run.ts). */
export function upcoming(steps: AgentStep[]): AgentStep[] {
  const decision = steps.find((s) => s.agent === 'consent' && s.state === 'done' && /^(agreed|declined|unclear)/.test(s.detail ?? ''))?.detail;
  const plan = decision && !decision.startsWith('agreed') ? DECLINED_PLAN : AGREED_PLAN;
  const seen = new Set(steps.map((s) => s.agent));
  const last = steps.length ? plan.indexOf(steps[steps.length - 1].agent) : -1;
  return plan
    .filter((a, i) => !seen.has(a) && i > last)
    .map((a) => ({ id: `q-${a}`, agent: a, label: AGENTS[a].role, state: 'queued' as const, startedAt: 0 }));
}

const secs = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);

export function AgentSteps({ steps, showQueued = true, now }: { steps: AgentStep[]; showQueued?: boolean; now?: number }) {
  const rows = showQueued ? [...steps, ...upcoming(steps)] : steps;
  const agents = new Set(steps.filter((s) => s.agent !== 'device').map((s) => s.agent)).size;
  const total = steps.reduce((n, s) => n + (s.ms ?? (s.state === 'running' && now ? now - s.startedAt : 0)), 0);
  return (
    <View>
      <View style={s.head}>
        <T variant="meta" accessibilityRole="header">
          Agent activity
        </T>
        <T variant="caption">
          {agents ? `${agents} agent${agents === 1 ? '' : 's'} · ${steps.length} step${steps.length === 1 ? '' : 's'}` : 'Starting'}
          {total > 0 ? ` · ${secs(total)}` : ''}
        </T>
      </View>
      <View style={s.group}>
        {rows.map((st, i) => (
          <StepRow key={st.id} st={st} first={i === 0} last={i === rows.length - 1} now={now} />
        ))}
      </View>
    </View>
  );
}

/** Collapsed "how this was made" row for a saved conversation; expands to the full agent timeline. */
export function AgentActivity({ conversationId }: { conversationId: string }) {
  const [steps, setSteps] = useState<AgentStep[] | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    api.conversationSteps(conversationId).then(setSteps, () => setSteps([]));
  }, [conversationId]);
  if (!steps?.length) return null;
  const agents = new Set(steps.map((x) => x.agent)).size;
  return (
    <View style={{ marginBottom: space.xl }}>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => [s.toggle, pressed && { opacity: 0.7 }]}
      >
        <Workflow size={22} strokeWidth={1.5} color={color.ink} />
        <View style={{ flex: 1 }}>
          <T variant="body">How NetBadge handled this</T>
          <T variant="meta">{`${agents} agents · ${steps.length} steps${steps.some((x) => x.agent === 'privacy' && x.state === 'done') ? ' · audio deleted' : ''}`}</T>
        </View>
        <ChevronDown size={20} strokeWidth={1.75} color={color.secondary} style={open ? { transform: [{ rotate: '180deg' }] } : undefined} />
      </Pressable>
      {open ? (
        <View style={{ marginTop: space.md }}>
          <AgentSteps steps={steps} showQueued={false} />
        </View>
      ) : null}
    </View>
  );
}

function StepRow({ st, first, last, now }: { st: AgentStep; first: boolean; last: boolean; now?: number }) {
  const a = AGENTS[st.agent] ?? AGENTS.intake;
  const queued = st.state === 'queued';
  const running = st.state === 'running';
  const ms = st.ms ?? (running && now ? Math.max(0, now - st.startedAt) : undefined);
  return (
    <Animated.View
      entering={FadeInDown.duration(220)}
      style={s.row}
      accessible
      accessibilityLabel={`${a.name}: ${st.label}${st.detail ? `. ${st.detail}` : ''}. ${running ? 'In progress' : st.state}`}
    >
      <View style={s.rail}>
        <View style={[s.line, first && s.lineHidden]} />
        <View style={[s.node, st.state === 'done' && s.nodeDone, st.state === 'failed' && s.nodeFailed, queued && s.nodeQueued]}>
          {running ? (
            <ActivityIndicator size="small" color={color.accent} />
          ) : st.state === 'done' ? (
            <Check size={14} strokeWidth={2.5} color={color.onAccent} />
          ) : st.state === 'failed' ? (
            <X size={14} strokeWidth={2.5} color={color.onAccent} />
          ) : (
            <a.Icon size={14} strokeWidth={1.75} color={color.slate} />
          )}
        </View>
        <View style={[s.line, last && s.lineHidden]} />
      </View>
      <View style={[s.body, queued && { opacity: 0.55 }]}>
        <View style={s.top}>
          <a.Icon size={12} strokeWidth={2} color={color.secondary} />
          <T variant="caption" style={s.agent} numberOfLines={1}>
            {a.name}
          </T>
          {st.tool ? (
            <View style={s.tool}>
              <T style={s.toolText} numberOfLines={1}>
                {st.tool}
              </T>
            </View>
          ) : null}
          <View style={{ flex: 1 }} />
          <T variant="caption">{queued ? 'Up next' : ms != null ? secs(ms) : ''}</T>
        </View>
        <T variant="body" style={running ? s.labelLive : undefined}>
          {running ? `${st.label}…` : st.label}
        </T>
        {st.detail ? <T variant="meta">{st.detail}</T> : null}
      </View>
    </Animated.View>
  );
}

const NODE = 24;
const s = StyleSheet.create({
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: color.surface,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.borderSubtle,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginHorizontal: space.xs, marginBottom: space.sm },
  group: {
    backgroundColor: color.surface,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.borderSubtle,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  row: { flexDirection: 'row', gap: space.md },
  rail: { width: NODE, alignItems: 'center' },
  line: { width: 2, flex: 1, minHeight: space.sm, backgroundColor: color.borderSubtle },
  lineHidden: { backgroundColor: 'transparent' },
  node: {
    width: NODE,
    height: NODE,
    borderRadius: NODE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.surface,
    borderWidth: 1.5,
    borderColor: color.accent,
  },
  nodeDone: { backgroundColor: color.accent, borderColor: color.accent },
  nodeFailed: { backgroundColor: color.slate, borderColor: color.slate },
  nodeQueued: { borderColor: color.border, borderStyle: 'dashed' },
  body: { flex: 1, paddingVertical: space.sm + 2, gap: 2 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  agent: { textTransform: 'uppercase', letterSpacing: 0.4, fontFamily: font.bodyMedium },
  tool: { backgroundColor: color.chip, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1, maxWidth: 150 },
  toolText: { fontFamily: font.bodyMedium, fontSize: 11, lineHeight: 15, color: color.secondary },
  labelLive: { fontFamily: font.bodyMedium },
});
