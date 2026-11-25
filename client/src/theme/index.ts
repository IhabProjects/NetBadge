// Theme built from design/tokens.json (copied to ./tokens.json; run `npm run tokens` after editing the source).
import type { TextStyle } from 'react-native';
import tokens from './tokens.json';

const c = tokens.color;

export const color = {
  bg: c.bg,
  surface: c.surface,
  ink: c.text.primary,
  secondary: c.text.secondary,
  onAccent: c.text.onAccent,
  accent: c.accent,
  slate: c.brand.slate,
  border: c.border,
  borderSubtle: c.borderSubtle,
  chip: c.chipNeutralBg,
  scrim: c.scrim,
  /** ONLY for "recording, everyone agreed". Anywhere else is a bug. */
  agreed: c.state.agreed,
} as const;

export const font = {
  display: 'Outfit_600SemiBold',
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
} as const;

type TypeKey = keyof typeof tokens.type;
export type Variant = TypeKey;

export const type = Object.fromEntries(
  (Object.keys(tokens.type) as TypeKey[]).map((k) => {
    const t = tokens.type[k] as { family: keyof typeof font; size: number; lineHeight: number; color?: string };
    const style: TextStyle = {
      fontFamily: font[t.family],
      fontSize: t.size,
      lineHeight: t.lineHeight,
      color: t.color === 'text.secondary' ? color.secondary : color.ink,
    };
    return [k, style];
  }),
) as Record<TypeKey, TextStyle>;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;
export const layout = tokens.layout;
export const radius = tokens.radius;

export const elevation = {
  card: {
    shadowColor: color.ink,
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
} as const;

export const icon = { size: 24, stroke: 1.5 } as const;
