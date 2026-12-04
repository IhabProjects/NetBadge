import { CloudOff, FlaskConical, type LucideIcon, RotateCw } from 'lucide-react-native';
import { ReactNode, useEffect } from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { color, radius, space } from '@/theme';
import { Button, T } from './ui';

/** Empty state: icon tile, title, one-line reason, optional action. Never a blank screen. */
export function EmptyState({
  Icon,
  title,
  body,
  action,
  compact,
}: {
  Icon: LucideIcon;
  title: string;
  body: string;
  action?: { label: string; onPress: () => void };
  compact?: boolean;
}) {
  return (
    <Animated.View entering={FadeIn.duration(200)} style={[s.empty, compact && s.emptyCompact]} accessible accessibilityLabel={`${title}. ${body}`}>
      <View style={s.emptyIcon}>
        <Icon size={26} strokeWidth={1.75} color={color.accent} />
      </View>
      <T variant="heading" style={{ textAlign: 'center' }}>
        {title}
      </T>
      <T variant="meta" style={{ textAlign: 'center', maxWidth: 300 }}>
        {body}
      </T>
      {action ? <Button label={action.label} onPress={action.onPress} style={{ marginTop: space.md, minWidth: 200 }} /> : null}
    </Animated.View>
  );
}

/** Error state with retry. Message is plain language; technical detail stays in logs. */
export function ErrorState({ title = 'Something went wrong', body, onRetry }: { title?: string; body: string; onRetry: () => void }) {
  return (
    <View style={s.empty} accessibilityRole="alert">
      <View style={s.emptyIcon}>
        <CloudOff size={26} strokeWidth={1.75} color={color.accent} />
      </View>
      <T variant="heading" style={{ textAlign: 'center' }}>
        {title}
      </T>
      <T variant="meta" style={{ textAlign: 'center', maxWidth: 300 }}>
        {body}
      </T>
      <Button
        kind="secondary"
        label="Try again"
        icon={<RotateCw size={16} strokeWidth={1.75} color={color.ink} />}
        onPress={onRetry}
        style={{ marginTop: space.md, minWidth: 200 }}
      />
    </View>
  );
}

/** Pulsing placeholder block. Static under reduced motion. */
export function Skeleton({ style }: { style?: ViewStyle }) {
  const o = useSharedValue(1);
  const reduce = useReducedMotion();
  useEffect(() => {
    if (!reduce) o.value = withRepeat(withTiming(0.45, { duration: 800 }), -1, true);
  }, [o, reduce]);
  const a = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[s.sk, style, a]} />;
}

/** Placeholder for a grouped conversation list while loading. */
export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <View accessibilityLabel="Loading conversations" accessibilityRole="progressbar">
      <Skeleton style={{ width: 70, height: 12, marginLeft: space.xs, marginBottom: space.sm }} />
      <View style={s.group}>
        {Array.from({ length: rows }, (_, i) => (
          <View key={i} style={[s.skRow, i > 0 && s.skSep]}>
            <Skeleton style={{ width: 40, height: 40, borderRadius: 12 }} />
            <View style={{ flex: 1, gap: 8 }}>
              <Skeleton style={{ width: '70%', height: 14 }} />
              <Skeleton style={{ width: '90%', height: 12 }} />
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Slim banner shown while the phone is offline. */
export function OfflineBanner({ visible, children }: { visible: boolean; children: ReactNode }) {
  if (!visible) return null;
  return (
    <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(150)} style={s.banner} accessibilityLiveRegion="polite" accessibilityRole="alert">
      <CloudOff size={16} strokeWidth={1.75} color={color.ink} />
      <T variant="caption" color={color.ink} style={{ flex: 1 }}>
        {children}
      </T>
    </Animated.View>
  );
}

/** Shown only with EXPO_PUBLIC_DEMO=1, so sample data is never mistaken for real conversations. */
export function DemoBanner({ visible }: { visible: boolean }) {
  if (!visible) return null;
  return (
    <View style={s.banner} accessibilityRole="text">
      <FlaskConical size={16} strokeWidth={1.75} color={color.ink} />
      <T variant="caption" color={color.ink} style={{ flex: 1 }}>
        Demo mode: sample data on this phone. No server, no AI calls, nothing is uploaded.
      </T>
    </View>
  );
}

const s = StyleSheet.create({
  empty: { alignItems: 'center', gap: space.sm, paddingVertical: space.xxxl, paddingHorizontal: space.xl },
  emptyCompact: { paddingVertical: space.xl },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: 'rgba(31,59,92,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.sm,
  },
  sk: { backgroundColor: '#E6E3DE', borderRadius: 6 },
  group: {
    backgroundColor: color.surface,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.borderSubtle,
    overflow: 'hidden',
  },
  skRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg },
  skSep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.borderSubtle },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 2,
    borderRadius: radius.card,
    backgroundColor: color.chip,
    marginBottom: space.lg,
  },
});
