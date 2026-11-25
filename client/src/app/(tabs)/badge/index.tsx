import Constants from 'expo-constants';
import { router } from 'expo-router';
import { CircleDot, Info } from 'lucide-react-native';
import { ScrollView, StyleSheet, Switch, View } from 'react-native';

import { BadgeArt } from '@/components/BadgeArt';
import { Button, ListGroup, ListRow, T } from '@/components/ui';
import { useStore } from '@/data/store';
import { color, font, layout, radius, space } from '@/theme';
import { haptic } from '@/theme/platform';

/** Badge: pairing (FR10), transfer + resume + offline queue (FR11). */
export default function Badge() {
  const { transfer, startTransfer, pendingOnBadge, online, demoOnline, setDemoOnline } = useStore();
  const busy = transfer.status === 'transferring';
  const queued = transfer.status === 'queued' ? transfer.count : 0;

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content}>
      <View style={s.hero}>
        <BadgeArt width={168} />
        <View style={s.status}>
          <View style={s.statusDot} />
          <T variant="label">NBeta · Connected</T>
        </View>

        <View style={s.stats}>
          <Stat value={busy ? `${transfer.done}/${transfer.total}` : String(pendingOnBadge)} label="On badge" />
          <View style={s.statSep} />
          <Stat value={String(queued)} label="Queued" />
          <View style={s.statSep} />
          <Stat value={online ? 'Online' : 'Offline'} label="Phone" />
        </View>

        {busy ? (
          <View style={s.track} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: transfer.total, now: transfer.done }}>
            <View style={[s.fill, { width: `${Math.max(6, (transfer.done / transfer.total) * 100)}%` }]} />
          </View>
        ) : null}

        <Button
          label={busy ? 'Transferring…' : pendingOnBadge ? `Transfer ${pendingOnBadge} recording${pendingOnBadge > 1 ? 's' : ''}` : 'Everything transferred'}
          onPress={startTransfer}
          loading={busy}
          disabled={pendingOnBadge === 0}
          style={{ alignSelf: 'stretch' }}
        />
        <T variant="caption" style={{ textAlign: 'center' }}>
          {queued
            ? 'Queued recordings upload when the phone is back online.'
            : 'The badge deletes a file only after the phone confirms it arrived intact.'}
        </T>
      </View>

      <ListGroup header="Learn">
        <ListRow
          icon={<Info size={20} strokeWidth={1.75} color={color.ink} />}
          title="How consent works"
          chevron
          onPress={() => router.push('/badge/how-it-works')}
        />
      </ListGroup>

      <ListGroup header="Demo" footer="Prototype controls. Removed when the real badge is connected.">
        <ListRow
          title="Phone online"
          right={
            <Switch
              value={demoOnline}
              onValueChange={(v) => {
                haptic.tap();
                setDemoOnline(v);
              }}
              trackColor={{ true: color.accent, false: color.borderSubtle }}
              thumbColor={color.surface}
              ios_backgroundColor={color.borderSubtle}
              // react-native-web defaults the active thumb to teal-green: forbidden (green = agreed only)
              {...({ activeThumbColor: color.surface, activeTrackColor: color.accent } as object)}
              accessibilityLabel="Phone online"
            />
          }
        />
        <ListRow
          icon={<CircleDot size={20} strokeWidth={1.75} color={color.ink} />}
          title="Simulate a badge recording"
          chevron
          onPress={() => router.push('/record')}
        />
      </ListGroup>

      <T variant="caption" style={{ textAlign: 'center' }}>
        NetBadge {Constants.expoConfig?.version ?? ''}
      </T>
    </ScrollView>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={s.stat} accessible accessibilityLabel={`${label}: ${value}`}>
      <T style={s.statValue}>{value}</T>
      <T variant="caption">{label}</T>
    </View>
  );
}

const s = StyleSheet.create({
  content: { paddingHorizontal: layout.screenPaddingX, paddingTop: space.sm, paddingBottom: space.xxxl },
  hero: {
    alignItems: 'center',
    gap: space.md,
    padding: space.xl,
    paddingTop: space.lg,
    marginBottom: space.xl,
    borderRadius: radius.sheet,
    backgroundColor: color.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.borderSubtle,
  },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    height: 32,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: color.bg,
  },
  statusDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.accent },
  stats: { flexDirection: 'row', alignSelf: 'stretch', marginVertical: space.sm },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
  statValue: { fontFamily: font.display, fontSize: 20, lineHeight: 26, color: color.ink, fontVariant: ['tabular-nums'] },
  statSep: { width: StyleSheet.hairlineWidth, backgroundColor: color.borderSubtle },
  track: { alignSelf: 'stretch', height: 4, borderRadius: 2, backgroundColor: color.borderSubtle, overflow: 'hidden' },
  fill: { height: 4, backgroundColor: color.accent },
});
