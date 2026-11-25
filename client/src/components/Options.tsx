import {
  Briefcase,
  Cloud,
  Coins,
  Compass,
  Cpu,
  CreditCard,
  Factory,
  Globe,
  GraduationCap,
  Handshake,
  HandHeart,
  HeartPulse,
  Landmark,
  Leaf,
  Lightbulb,
  type LucideIcon,
  Newspaper,
  Package,
  Plane,
  Rocket,
  Scale,
  ShoppingBag,
  Sprout,
  Tag,
  TrendingUp,
  Truck,
  UserPlus,
  Users,
} from 'lucide-react-native';
import { Check } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { color, radius, space } from '@/theme';
import { haptic, isIOS } from '@/theme/platform';
import { T } from './ui';

export type Option = { label: string; hint: string; Icon: LucideIcon };

export const INDUSTRY_OPTIONS: Option[] = [
  { label: 'Fintech', hint: 'Payments, lending, banking', Icon: Landmark },
  { label: 'Agritech', hint: 'Farming, water, food', Icon: Sprout },
  { label: 'Healthtech', hint: 'Care, clinics, pharma', Icon: HeartPulse },
  { label: 'Edtech', hint: 'Learning, skills, schools', Icon: GraduationCap },
  { label: 'E-commerce', hint: 'Online retail, D2C', Icon: ShoppingBag },
  { label: 'SaaS', hint: 'Software for businesses', Icon: Cloud },
  { label: 'Logistics', hint: 'Delivery, freight, supply', Icon: Truck },
  { label: 'Cleantech', hint: 'Energy, waste, climate', Icon: Leaf },
  { label: 'Tourism', hint: 'Travel, hospitality', Icon: Plane },
  { label: 'Media', hint: 'Content, creators, ads', Icon: Newspaper },
  { label: 'Manufacturing', hint: 'Industry, hardware', Icon: Factory },
  { label: 'Social impact', hint: 'NGOs, inclusion', Icon: HandHeart },
];

export const GOAL_OPTIONS: Option[] = [
  { label: 'Meet investors', hint: 'Angels, VCs and funds for your next round', Icon: TrendingUp },
  { label: 'Find customers', hint: 'Pilots, first buyers, distribution', Icon: Briefcase },
  { label: 'Find a co-founder', hint: 'Someone to build the company with', Icon: Users },
  { label: 'Find partners', hint: 'Suppliers, channels, integrations', Icon: Handshake },
  { label: 'Hire talent', hint: 'Engineers, sales, operators', Icon: UserPlus },
  { label: 'Find a mentor', hint: 'Advice from people who have done it', Icon: Compass },
  { label: 'Learn the market', hint: 'Trends, competitors, pricing', Icon: Lightbulb },
];

export const TOPIC_OPTIONS: Option[] = [
  { label: 'Fundraising', hint: '', Icon: Coins },
  { label: 'Go-to-market', hint: '', Icon: Rocket },
  { label: 'Product', hint: '', Icon: Package },
  { label: 'Hardware', hint: '', Icon: Cpu },
  { label: 'AI', hint: '', Icon: Lightbulb },
  { label: 'Payments', hint: '', Icon: CreditCard },
  { label: 'Regulation', hint: '', Icon: Scale },
  { label: 'Export', hint: '', Icon: Globe },
  { label: 'Pricing', hint: '', Icon: Tag },
  { label: 'Hiring', hint: '', Icon: UserPlus },
];

type PickProps = {
  options: Option[];
  value: string[];
  max: number;
  onChange: (v: string[]) => void;
};

function toggle({ value, max, onChange }: PickProps, label: string) {
  const on = value.includes(label);
  if (!on && value.length >= max) {
    haptic.warning();
    return;
  }
  haptic.tap();
  onChange(on ? value.filter((v) => v !== label) : [...value, label]);
}

/** 2-column tile grid: icon, label, hint. */
export function TileGrid(props: PickProps & { compact?: boolean }) {
  const { options, value, max, compact } = props;
  const full = value.length >= max;
  return (
    <View style={s.grid}>
      {options.map(({ label, hint, Icon }) => {
        const on = value.includes(label);
        return (
          <Pressable
            key={label}
            onPress={() => toggle(props, label)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on, disabled: !on && full }}
            accessibilityLabel={hint ? `${label}, ${hint}` : label}
            android_ripple={{ color: 'rgba(31,59,92,0.08)', foreground: true }}
            style={({ pressed }) => [
              s.tile,
              compact && s.tileCompact,
              on && s.on,
              !on && full && s.dim,
              pressed && isIOS && { transform: [{ scale: 0.98 }] },
            ]}
          >
            <View style={[s.iconBox, compact && s.iconBoxSm, on && s.iconBoxOn]}>
              <Icon size={compact ? 18 : 20} strokeWidth={1.75} color={on ? color.onAccent : color.accent} />
            </View>
            <View style={{ flex: compact ? 1 : undefined, gap: 2 }}>
              <T variant="label" style={{ fontSize: 15 }} numberOfLines={1}>
                {label}
              </T>
              {!compact && hint ? (
                <T variant="caption" numberOfLines={2}>
                  {hint}
                </T>
              ) : null}
            </View>
            {on ? <CheckBadge /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** Full-width option list: icon, title, description, check. */
export function OptionList(props: PickProps) {
  const { options, value, max } = props;
  const full = value.length >= max;
  return (
    <View style={{ gap: space.sm }}>
      {options.map(({ label, hint, Icon }) => {
        const on = value.includes(label);
        return (
          <Pressable
            key={label}
            onPress={() => toggle(props, label)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on, disabled: !on && full }}
            accessibilityLabel={`${label}, ${hint}`}
            android_ripple={{ color: 'rgba(31,59,92,0.08)', foreground: true }}
            style={({ pressed }) => [s.row, on && s.on, !on && full && s.dim, pressed && isIOS && { opacity: 0.85 }]}
          >
            <View style={[s.iconBox, on && s.iconBoxOn]}>
              <Icon size={20} strokeWidth={1.75} color={on ? color.onAccent : color.accent} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <T variant="label" style={{ fontSize: 16 }}>
                {label}
              </T>
              <T variant="caption">{hint}</T>
            </View>
            <View style={[s.radio, on && s.radioOn]}>{on ? <Check size={14} strokeWidth={3} color={color.onAccent} /> : null}</View>
          </Pressable>
        );
      })}
    </View>
  );
}

function CheckBadge() {
  return (
    <View style={s.badge}>
      <Check size={12} strokeWidth={3} color={color.onAccent} />
    </View>
  );
}

const TINT = 'rgba(31,59,92,0.08)';

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm + 2 },
  tile: {
    width: '48.4%',
    minHeight: 112,
    padding: space.md + 2,
    gap: space.md,
    borderRadius: radius.card + 2,
    borderWidth: 1.5,
    borderColor: color.borderSubtle,
    backgroundColor: color.surface,
    overflow: 'hidden',
  },
  tileCompact: { minHeight: 0, flexDirection: 'row', alignItems: 'center', paddingVertical: space.md, gap: space.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md + 2,
    borderRadius: radius.card + 2,
    borderWidth: 1.5,
    borderColor: color.borderSubtle,
    backgroundColor: color.surface,
    overflow: 'hidden',
  },
  on: { borderColor: color.accent, backgroundColor: '#EEF1F5' },
  dim: { opacity: 0.45 },
  iconBox: { width: 36, height: 36, borderRadius: 10, backgroundColor: TINT, alignItems: 'center', justifyContent: 'center' },
  iconBoxSm: { width: 32, height: 32, borderRadius: 9 },
  iconBoxOn: { backgroundColor: color.accent },
  badge: {
    position: 'absolute',
    top: space.sm + 2,
    right: space.sm + 2,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: color.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: color.slate,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { backgroundColor: color.accent, borderColor: color.accent },
});
