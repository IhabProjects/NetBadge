import Constants from 'expo-constants';
import { router } from 'expo-router';
import { BatteryMedium, Bluetooth, Clock, Info, Mic, Unlink } from 'lucide-react-native';
import { ScrollView, StyleSheet, View } from 'react-native';

import { BadgeArt } from '@/components/BadgeArt';
import { Button, ListGroup, ListRow, T } from '@/components/ui';
import { useBadge, type Conn } from '@/badge/BadgeProvider';
import { useStore } from '@/data/store';
import { color, font, layout, radius, space } from '@/theme';
import { haptic } from '@/theme/platform';

const CONN_LABEL: Record<Conn, string> = {
  unsupported: 'Bluetooth needs the NetBadge app build',
  bluetooth_off: 'Bluetooth is off',
  disconnected: 'Not connected',
  connecting: 'Connecting…',
  connected: 'NBeta · Connected',
};

const mb = (b: number) => `${(b / 1024 / 1024).toFixed(1)} MB`;

/** Badge: pairing (FR10), transfer with resume (FR11), delete-after-confirm (FR12), offline queue. */
export default function Badge() {
  const { conn, paired, status, transfer, error, connect, disconnect, transferAll } = useBadge();
  const { queued, processing, online } = useStore();
  const connected = conn === 'connected';
  const onBadge = status?.files ?? 0;
  const busy = !!transfer;

  const primary = () => {
    haptic.tap();
    if (connected) void transferAll();
    else void connect();
  };

  const primaryLabel = busy
    ? `Transferring ${transfer.file} of ${transfer.files}…`
    : !connected
      ? conn === 'connecting'
        ? 'Connecting…'
        : paired
          ? 'Connect badge'
          : 'Pair badge'
      : status?.recording
        ? 'Badge is recording'
        : onBadge
          ? `Transfer ${onBadge} recording${onBadge > 1 ? 's' : ''}`
          : 'Everything transferred';

  const caption = error
    ? error
    : conn === 'unsupported'
      ? 'Install the NetBadge development build to pair the badge. You can still record with the phone.'
      : conn === 'bluetooth_off'
        ? 'Turn on Bluetooth, then pair.'
        : !connected
          ? paired
            ? 'Keep the badge close to the phone.'
            : 'First time: hold the badge button for 5 seconds until the light blinks, then pair.'
          : queued.length && !online
            ? `${queued.length} recording${queued.length > 1 ? 's' : ''} saved on the phone. They upload when you are back online.`
            : 'The badge deletes a file only after the phone confirms it arrived intact.';

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content}>
      <View style={s.hero}>
        <BadgeArt width={168} recording={!!status?.recording} />
        <View style={s.status} accessibilityLiveRegion="polite">
          <View style={[s.statusDot, !connected && { backgroundColor: color.slate }]} />
          <T variant="label">{CONN_LABEL[conn]}</T>
        </View>

        <View style={s.stats}>
          <Stat value={connected ? String(onBadge) : '–'} label="On badge" />
          <View style={s.statSep} />
          <Stat value={String(queued.length)} label="On phone" />
          <View style={s.statSep} />
          <Stat value={String(processing.length)} label="Checking" />
        </View>

        {busy ? (
          <View style={{ alignSelf: 'stretch', gap: space.xs }}>
            <View style={s.track} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: transfer.total, now: transfer.bytes }}>
              <View style={[s.fill, { width: `${Math.max(4, (transfer.bytes / Math.max(1, transfer.total)) * 100)}%` }]} />
            </View>
            <T variant="caption" style={{ textAlign: 'center' }}>
              {mb(transfer.bytes)} of {mb(transfer.total)}
            </T>
          </View>
        ) : null}

        <Button
          label={primaryLabel}
          onPress={primary}
          loading={busy || conn === 'connecting'}
          disabled={conn === 'unsupported' || (connected && (onBadge === 0 || !!status?.recording))}
          style={{ alignSelf: 'stretch' }}
        />
        <T variant="caption" style={{ textAlign: 'center' }} accessibilityLiveRegion="polite">
          {caption}
        </T>
      </View>

      {connected && status ? (
        <ListGroup header="Badge">
          <ListRow icon={<BatteryMedium size={20} strokeWidth={1.75} color={color.ink} />} title="Battery" value={status.battery === null ? 'On USB' : `${status.battery}%`} />
          <ListRow icon={<Clock size={20} strokeWidth={1.75} color={color.ink} />} title="Clock" value={status.clockSet ? 'Set by phone' : 'Not set'} />
          {!status.sdOk ? <ListRow icon={<Info size={20} strokeWidth={1.75} color={color.ink} />} title="No memory card" subtitle="Insert the microSD card to record" /> : null}
          <ListRow icon={<Bluetooth size={20} strokeWidth={1.75} color={color.ink} />} title="Firmware" value={status.firmware} />
          <ListRow icon={<Unlink size={20} strokeWidth={1.75} color={color.ink} />} title="Disconnect" onPress={() => void disconnect()} />
        </ListGroup>
      ) : null}

      <ListGroup header="Record" footer="No badge with you? The phone plays the same announcement and uses the same consent check.">
        <ListRow icon={<Mic size={20} strokeWidth={1.75} color={color.ink} />} title="Record with the phone" chevron onPress={() => router.push('/record')} />
      </ListGroup>

      <ListGroup header="Learn">
        <ListRow icon={<Info size={20} strokeWidth={1.75} color={color.ink} />} title="How consent works" chevron onPress={() => router.push('/badge/how-it-works')} />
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
