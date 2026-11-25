import { Check, ChevronRight } from 'lucide-react-native';
import { Children, ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextProps,
  View,
  ViewStyle,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { color, elevation, layout, radius, space, type, Variant } from '@/theme';
import { haptic, isIOS } from '@/theme/platform';

/* ---------- Text ---------- */

export function T({
  variant = 'body',
  color: tint,
  style,
  ...rest
}: TextProps & { variant?: Variant; color?: string }) {
  return (
    <Text
      maxFontSizeMultiplier={variant === 'display' || variant === 'title' ? 1.3 : 1.8}
      {...rest}
      style={[type[variant], tint ? { color: tint } : null, style]}
    />
  );
}

/* ---------- Logo (approved mark, exact geometry from assets/logo.svg) ---------- */

const MARK_PATH =
  'M 1024.63 1422.51 C 975.574 1454.34 934.17 1458.05 878.251 1458.07 L 812.132 1458.05 L 734.037 1458.13 C 706.59 1458.15 678.32 1459.05 651.382 1453.46 C 619.701 1446.73 589.8 1433.38 563.639 1414.29 C 516.283 1379.51 481.002 1324.43 472.518 1266.11 C 468.404 1237.83 469.541 1196.23 469.433 1166.74 L 469.382 999.529 L 469.164 872.195 C 469.146 843.883 468.165 805.916 472.875 778.584 C 479.118 743.852 493.395 711.061 514.566 682.828 C 550.166 634.124 603.811 601.73 663.489 592.899 C 683.503 589.962 706.434 590.156 726.78 590.127 L 795.896 590.123 L 869.362 590.133 C 893.456 590.151 918.563 589.82 942.298 593.649 C 965.533 597.397 1005.1 611.196 1024.15 625.375 C 1054 610.069 1071.16 600.196 1105.99 594.13 C 1132.66 589.486 1153.73 590.2 1180.59 590.178 L 1264.97 590.459 C 1295.91 590.616 1346.49 589.087 1375.55 591.689 C 1391.31 593.077 1406.85 596.272 1421.88 601.211 C 1479.98 620.525 1528.07 662.05 1555.65 716.713 C 1567.59 740.684 1575.19 766.575 1578.11 793.191 C 1580.73 817.191 1579.86 848.852 1579.83 873.617 L 1579.86 990.91 L 1579.44 1156.77 C 1579.36 1183.99 1580.61 1219.94 1578.7 1246.54 C 1577.41 1265.72 1573.68 1284.66 1567.6 1302.9 C 1541 1382.59 1467.38 1444.18 1384.16 1455.64 C 1363.08 1458.55 1341.69 1458.1 1320.46 1458.09 L 1249.7 1458.06 L 1177.62 1458.1 C 1160.34 1458.12 1141.7 1458.57 1124.59 1457.01 C 1106.91 1455.41 1089.49 1451.69 1072.69 1445.94 C 1054.85 1439.86 1041.09 1432.88 1025.33 1422.86 C 1081.6 1381.74 1115.71 1340.07 1128.2 1268.53 C 1132.63 1243.17 1130.98 1197.17 1130.99 1170 L 1130.95 1010.44 L 1130.93 872.696 C 1130.97 845.067 1132.33 806.029 1128.17 779.967 C 1122.99 745.774 1109.61 713.344 1089.17 685.446 C 1074.07 664.925 1046.83 637.356 1023.94 625.697 C 995.088 645.653 974.088 662.667 954.571 692.866 C 937.008 720.04 924.34 749.658 920.223 781.914 C 916.706 809.465 917.806 839.73 917.867 867.683 L 917.988 994.613 L 917.929 1161.25 C 917.918 1197.22 915.687 1243.77 922.558 1277.91 C 935.123 1340.34 971.469 1388.16 1024.63 1422.51 z';

/** Mark height in dp. Brand rule: >= 16. */
export function Logo({ size = 24 }: { size?: number }) {
  const w = (size * 1112) / 870;
  return (
    <Svg width={w} height={size} viewBox="468 589 1112 870" accessibilityLabel="NetBadge">
      <Path d={MARK_PATH} fill={color.ink} />
    </Svg>
  );
}

export function Wordmark() {
  return (
    <View style={styles.row} accessibilityRole="header" accessibilityLabel="NetBadge">
      <Logo size={22} />
      <T variant="heading" style={{ fontSize: 18 }}>
        NetBadge
      </T>
    </View>
  );
}

/* ---------- Card ---------- */

export function Card({
  children,
  onPress,
  style,
  accessibilityLabel,
}: {
  children: ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  if (!onPress) return <View style={[styles.card, style]}>{children}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      android_ripple={RIPPLE}
      style={({ pressed }) => [styles.card, pressed && isIOS && styles.pressed, style]}
    >
      {children}
    </Pressable>
  );
}

const RIPPLE = { color: 'rgba(21,26,33,0.08)', foreground: true } as const;

/* ---------- Grouped list (iOS inset-grouped / Material list) ---------- */

export function ListGroup({ header, footer, children }: { header?: string; footer?: string; children: ReactNode }) {
  const items = Children.toArray(children).filter(Boolean);
  return (
    <View style={{ marginBottom: space.xl }}>
      {header ? (
        <T variant="meta" style={styles.groupHeader} accessibilityRole="header">
          {header}
        </T>
      ) : null}
      <View style={styles.group}>
        {items.map((child, i) => (
          <View key={i}>
            {i > 0 ? <View style={styles.separator} /> : null}
            {child}
          </View>
        ))}
      </View>
      {footer ? (
        <T variant="caption" style={styles.groupFooter}>
          {footer}
        </T>
      ) : null}
    </View>
  );
}

export function ListRow({
  icon,
  title,
  subtitle,
  value,
  right,
  onPress,
  chevron,
  accessibilityLabel,
}: {
  icon?: ReactNode;
  title: string;
  subtitle?: string;
  value?: string;
  right?: ReactNode;
  onPress?: () => void;
  chevron?: boolean;
  accessibilityLabel?: string;
}) {
  const body = (
    <View style={styles.listRow}>
      {icon ? <View style={styles.listIcon}>{icon}</View> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="body">{title}</T>
        {subtitle ? <T variant="meta">{subtitle}</T> : null}
      </View>
      {value ? <T variant="meta">{value}</T> : null}
      {right}
      {chevron ? <ChevronRight size={20} strokeWidth={1.5} color={color.slate} /> : null}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable
      onPress={onPress}
      android_ripple={RIPPLE}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      style={({ pressed }) => pressed && isIOS && { backgroundColor: color.chip }}
    >
      {body}
    </Pressable>
  );
}

/* ---------- Button ---------- */

type ButtonKind = 'primary' | 'danger' | 'secondary' | 'text';

export function Button({
  label,
  onPress,
  kind = 'primary',
  icon,
  loading,
  disabled,
  style,
}: {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  icon?: ReactNode;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const fg = kind === 'primary' || kind === 'danger' ? color.onAccent : kind === 'text' ? color.accent : color.ink;
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      android_ripple={kind === 'text' ? undefined : { color: 'rgba(244,242,238,0.2)', borderless: false }}
      style={({ pressed }) => [
        styles.btn,
        kind === 'primary' && { backgroundColor: color.accent },
        kind === 'danger' && { backgroundColor: color.ink },
        kind === 'secondary' && { borderWidth: 1, borderColor: color.border },
        kind === 'text' && { height: 44, paddingHorizontal: space.sm },
        { overflow: 'hidden' },
        (disabled || (pressed && isIOS)) && { opacity: disabled ? 0.45 : 0.8 },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : icon}
      <T variant="label" color={fg}>
        {label}
      </T>
    </Pressable>
  );
}

/* ---------- Chips / tags ---------- */

export function TimeChip({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      hitSlop={10}
      accessibilityRole="link"
      accessibilityLabel={`Open transcript at ${label}`}
      style={({ pressed }) => [styles.timeChip, pressed && { opacity: 0.85 }]}
    >
      <T variant="label" color={color.onAccent} style={{ fontVariant: ['tabular-nums'] }}>
        {label}
      </T>
    </Pressable>
  );
}

export function Tag({ label }: { label: string }) {
  return (
    <View style={styles.tag}>
      <T variant="caption">{label}</T>
    </View>
  );
}

/* ---------- Layout helpers ---------- */

export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <T variant="meta" style={{ marginBottom: space.sm, letterSpacing: 0.2 }}>
      {children}
    </T>
  );
}

export const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  card: {
    backgroundColor: color.surface,
    borderRadius: radius.card,
    padding: layout.cardPadding,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.borderSubtle,
    ...elevation.card,
  },
  pressed: { opacity: 0.85 },
  group: {
    backgroundColor: color.surface,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.borderSubtle,
    overflow: 'hidden',
  },
  groupHeader: { marginLeft: space.lg, marginBottom: space.sm, textTransform: 'uppercase', fontSize: 12, letterSpacing: 0.4 },
  groupFooter: { marginHorizontal: space.lg, marginTop: space.sm },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: color.borderSubtle, marginLeft: space.lg },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52, paddingHorizontal: space.lg, paddingVertical: space.md },
  listIcon: { width: 28, alignItems: 'center' },
  btn: {
    height: 48,
    borderRadius: radius.pill,
    paddingHorizontal: space.xl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  timeChip: {
    backgroundColor: color.accent,
    borderRadius: radius.chip,
    paddingHorizontal: space.md,
    height: 28,
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  tag: {
    backgroundColor: color.chip,
    borderRadius: radius.chip,
    paddingHorizontal: space.sm,
    height: 24,
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
});

/* ---------- Selectable chip (onboarding, filters) ---------- */

export function Chip({
  label,
  selected,
  onPress,
  disabled,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected, disabled }}
      accessibilityLabel={label}
      style={({ pressed }) => [
        chipStyles.chip,
        selected && chipStyles.on,
        disabled && !selected && { opacity: 0.4 },
        pressed && { opacity: 0.8 },
      ]}
    >
      {selected ? <Check size={16} strokeWidth={2.25} color={color.onAccent} /> : null}
      <T variant="label" color={selected ? color.onAccent : color.ink}>
        {label}
      </T>
    </Pressable>
  );
}

/** Read-only tag, outline style. `strong` = matches the user's profile. */
export function Pill({ label, strong }: { label: string; strong?: boolean }) {
  return (
    <View style={[chipStyles.pill, strong && { borderColor: color.accent, backgroundColor: 'rgba(31,59,92,0.06)' }]}>
      <T variant="caption" color={strong ? color.accent : color.secondary} style={{ fontFamily: 'Inter_500Medium' }}>
        {label}
      </T>
    </View>
  );
}

const chipStyles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 40,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: color.borderSubtle,
    backgroundColor: color.surface,
  },
  on: { backgroundColor: color.accent, borderColor: color.accent, paddingLeft: space.md },
  pill: {
    height: 24,
    paddingHorizontal: space.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: color.borderSubtle,
    justifyContent: 'center',
  },
});
