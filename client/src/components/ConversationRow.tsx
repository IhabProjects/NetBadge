import { router } from 'expo-router';
import { CircleSlash, Trash2 } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';

import { Pill, T } from '@/components/ui';
import { isShownAsAgreed, notRecordedReason } from '@/data/consent';
import { clock, minutes } from '@/data/format';
import { matchesFor, useProfile } from '@/data/profile';
import { useStore } from '@/data/store';
import type { Agreed, Conversation } from '@/data/types';
import { color, font, radius, space } from '@/theme';
import { haptic, isIOS } from '@/theme/platform';

const RIPPLE = { color: 'rgba(21,26,33,0.06)' } as const;

/** One conversation in a grouped list. Agreed rows open the summary; others show time + reason only (FR9). */
export function ConversationRow({ c }: { c: Conversation }) {
  const { remove } = useStore();
  const { profile } = useProfile();
  const agreed = isShownAsAgreed(c);

  const content = agreed ? (
    <Pressable
      onPress={() => router.push(`/conversation/${c.id}`)}
      android_ripple={RIPPLE}
      accessibilityRole="button"
      accessibilityLabel={`${c.title}, ${clock(c.startedAt)}`}
      style={({ pressed }) => [s.row, pressed && isIOS && { backgroundColor: color.chip }]}
    >
      <Monogram text={c.title} />
      <View style={s.main}>
        <View style={s.titleRow}>
          <T variant="body" style={s.title} numberOfLines={1}>
            {c.title}
          </T>
          <T variant="caption" style={s.time}>
            {clock(c.startedAt)}
          </T>
        </View>
        <T variant="meta" numberOfLines={1}>
          {c.summary.kind === 'insufficient'
            ? 'Not enough to summarise'
            : c.summary.discussed[0]?.text ?? c.summary.who[0]?.text ?? minutes(c.durationSec)}
        </T>
        <Tags c={c} matches={matchesFor(profile, c.tags)} />
      </View>
    </Pressable>
  ) : (
    // FR9: time and reason only. Nothing to open.
    <View style={s.row} accessible accessibilityLabel={`Not recorded, ${clock(c.startedAt)}, ${notRecordedReason(c)}`}>
      <View style={[s.tile, { backgroundColor: color.chip }]}>
        <CircleSlash size={20} strokeWidth={1.75} color={color.slate} />
      </View>
      <View style={s.main}>
        <View style={s.titleRow}>
          <T variant="body" style={[s.title, { color: color.secondary }]}>
            Not recorded
          </T>
          <T variant="caption" style={s.time}>
            {clock(c.startedAt)}
          </T>
        </View>
        <T variant="meta">{notRecordedReason(c)}</T>
      </View>
    </View>
  );

  return (
    <ReanimatedSwipeable
      friction={1.6}
      rightThreshold={56}
      overshootRight={false}
      renderRightActions={(_p, _t, methods) => (
        <Pressable
          onPress={() => {
            haptic.impact();
            methods.close();
            remove(c.id);
          }}
          accessibilityRole="button"
          accessibilityLabel="Delete conversation"
          style={s.swipeAction}
        >
          <Trash2 size={20} strokeWidth={1.75} color={color.onAccent} />
          <T variant="caption" color={color.onAccent} style={{ fontFamily: font.bodyMedium }}>
            Delete
          </T>
        </Pressable>
      )}
    >
      <View style={{ backgroundColor: color.surface }}>{content}</View>
    </ReanimatedSwipeable>
  );
}

function Tags({ c, matches }: { c: Agreed; matches: string[] }) {
  if (!c.tags.length) return null;
  const ordered = [...matches, ...c.tags.filter((t) => !matches.includes(t))].slice(0, 3);
  return (
    <View style={s.tags}>
      {ordered.map((t) => (
        <Pill key={t} label={t} strong={matches.includes(t)} />
      ))}
    </View>
  );
}

export function Monogram({ text }: { text: string }) {
  const letters = text
    .split(/[\s,]+/)
    .filter((w) => /^[A-Za-z]/.test(w))
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
  return (
    <View style={s.tile}>
      <T style={s.tileText}>{letters || '·'}</T>
    </View>
  );
}


/** Grouped container for conversation rows (inset separators). */
export function RowGroup({ children }: { children: React.ReactNode }) {
  return <View style={s.group}>{children}</View>;
}
export const RowSep = () => <View style={s.sep} />;

const s = StyleSheet.create({
  group: {
    backgroundColor: color.surface,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.borderSubtle,
    overflow: 'hidden',
  },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: color.borderSubtle, marginLeft: 72 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md + 2 },
  tile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(31,59,92,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileText: { fontFamily: font.display, fontSize: 15, lineHeight: 18, color: color.accent, letterSpacing: 0.3 },
  main: { flex: 1, gap: 3 },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  title: { flex: 1, fontFamily: font.bodyMedium, fontSize: 16 },
  time: { fontVariant: ['tabular-nums'] },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  swipeAction: { width: 84, backgroundColor: color.ink, alignItems: 'center', justifyContent: 'center', gap: 4 },
});
