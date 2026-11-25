import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { api } from '@/data/api';
import { color, radius, space } from '@/theme';
import { haptic } from '@/theme/platform';

import { T } from './ui';

/**
 * 1-5 rating of a transcript or summary (FR22; measures NFR3 / NFR4). Sent as an event: the score only.
 * Remembered for this session so the row does not ask twice.
 */
const given = new Map<string, number>();

export function Rate({ conversationId, target }: { conversationId: string; target: 'transcript' | 'summary' }) {
  const key = `${conversationId}:${target}`;
  const [score, setScore] = useState<number | null>(given.get(key) ?? null);
  const label = target === 'summary' ? 'How useful is this summary?' : 'How accurate is this transcript?';

  const pick = (n: number) => {
    haptic.tap();
    setScore(n);
    given.set(key, n);
    api.rate(conversationId, target, n).catch(() => {
      given.delete(key);
      setScore(null);
    });
  };

  return (
    <View style={s.wrap} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <T variant="label">{score ? 'Thanks, noted.' : label}</T>
      <View style={s.row}>
        {[1, 2, 3, 4, 5].map((n) => {
          const on = score !== null && n <= score;
          return (
            <Pressable
              key={n}
              onPress={() => pick(n)}
              accessibilityRole="radio"
              accessibilityState={{ checked: score === n }}
              accessibilityLabel={`${n} out of 5`}
              style={({ pressed }) => [s.dot, on && s.dotOn, pressed && { opacity: 0.7 }]}
            >
              <T variant="label" color={on ? color.onAccent : color.ink}>
                {n}
              </T>
            </Pressable>
          );
        })}
      </View>
      <View style={s.ends}>
        <T variant="caption">Poor</T>
        <T variant="caption">Excellent</T>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: {
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.card,
    backgroundColor: color.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.borderSubtle,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  dot: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.border,
  },
  dotOn: { backgroundColor: color.accent, borderColor: color.accent },
  ends: { flexDirection: 'row', justifyContent: 'space-between' },
});
