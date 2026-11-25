import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, T } from '@/components/ui';
import { color, font, radius, space } from '@/theme';
import { haptic } from '@/theme/platform';

const DAY = 86_400_000;
const WEEK = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const DURATIONS = [1, 2, 3, 4, 6];
/** 07:00 to 22:30, every 30 minutes. */
const TIMES = Array.from({ length: 32 }, (_, i) => 7 * 60 + i * 30);

const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const startOfDay = (ms: number) => {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

export type Range = { start: number; end: number };

/**
 * Custom date + time sheet: month grid, start-time grid, duration. One screen, no wheels,
 * the same on iOS and Android.
 */
export function DateTimeSheet({ visible, value, onDone, onCancel }: { visible: boolean; value: Range; onDone: (r: Range) => void; onCancel: () => void }) {
  const insets = useSafeAreaInsets();
  const [month, setMonth] = useState(() => {
    const d = new Date(value.start);
    return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  });
  const [day, setDay] = useState(() => startOfDay(value.start));
  const [startMin, setStartMin] = useState(() => {
    const d = new Date(value.start);
    return Math.min(22 * 60 + 30, Math.max(7 * 60, Math.round((d.getHours() * 60 + d.getMinutes()) / 30) * 30));
  });
  const [hours, setHours] = useState(() => Math.max(1, Math.round((value.end - value.start) / 3600_000)) || 2);
  const [today] = useState(() => startOfDay(Date.now()));

  const cells = useMemo(() => {
    const first = new Date(month);
    const lead = (first.getDay() + 6) % 7; // Monday first
    const daysIn = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    return Array.from({ length: Math.ceil((lead + daysIn) / 7) * 7 }, (_, i) => {
      const n = i - lead + 1;
      return n >= 1 && n <= daysIn ? new Date(first.getFullYear(), first.getMonth(), n).getTime() : null;
    });
  }, [month]);

  const shift = (k: number) => {
    haptic.tap();
    const d = new Date(month);
    setMonth(new Date(d.getFullYear(), d.getMonth() + k, 1).getTime());
  };

  const start = day + startMin * 60_000;
  const summary = `${new Date(day).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })} · ${hhmm(startMin)}–${hhmm((startMin + hours * 60) % (24 * 60))}`;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel}>
      <Pressable style={s.scrim} onPress={onCancel} accessibilityLabel="Close" />
      <View style={[s.sheet, { paddingBottom: insets.bottom + space.md }]}>
        <View style={s.grabber} />
        <ScrollView contentContainerStyle={{ gap: space.lg }} showsVerticalScrollIndicator={false}>
          <View style={s.monthHead}>
            <Pressable onPress={() => shift(-1)} hitSlop={10} style={s.nav} accessibilityLabel="Previous month">
              <ChevronLeft size={20} strokeWidth={1.75} color={color.ink} />
            </Pressable>
            <T variant="heading" style={{ flex: 1, textAlign: 'center' }}>
              {new Date(month).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
            </T>
            <Pressable onPress={() => shift(1)} hitSlop={10} style={s.nav} accessibilityLabel="Next month">
              <ChevronRight size={20} strokeWidth={1.75} color={color.ink} />
            </Pressable>
          </View>

          <View>
            <View style={s.week}>
              {WEEK.map((w) => (
                <T key={w} variant="caption" style={s.weekDay}>
                  {w}
                </T>
              ))}
            </View>
            <View style={s.grid}>
              {cells.map((ms, i) => {
                const sel = ms === day;
                const isToday = ms === today;
                return (
                  <View key={i} style={s.cell}>
                    {ms ? (
                      <Pressable
                        onPress={() => {
                          haptic.tap();
                          setDay(ms);
                        }}
                        accessibilityRole="button"
                        accessibilityState={{ selected: sel }}
                        accessibilityLabel={new Date(ms).toDateString()}
                        style={[s.dayBtn, isToday && !sel && s.today, sel && s.daySel]}
                      >
                        <T style={[s.dayText, sel && { color: color.onAccent }, ms < today && !sel && { color: color.secondary }]}>{new Date(ms).getDate()}</T>
                      </Pressable>
                    ) : null}
                  </View>
                );
              })}
            </View>
          </View>

          <View style={{ gap: space.sm }}>
            <T variant="caption">Starts</T>
            <View style={s.times}>
              {TIMES.map((m) => (
                <Pressable
                  key={m}
                  onPress={() => {
                    haptic.tap();
                    setStartMin(m);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: m === startMin }}
                  style={[s.time, m === startMin && s.timeSel]}
                >
                  <T style={[s.timeText, m === startMin && { color: color.onAccent }]}>{hhmm(m)}</T>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={{ gap: space.sm }}>
            <T variant="caption">Lasts</T>
            <View style={s.seg}>
              {DURATIONS.map((h) => (
                <Pressable
                  key={h}
                  onPress={() => {
                    haptic.tap();
                    setHours(h);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: h === hours }}
                  style={[s.segItem, h === hours && s.segOn]}
                >
                  <T variant="label" color={h === hours ? color.ink : color.secondary}>
                    {h} h
                  </T>
                </Pressable>
              ))}
            </View>
          </View>
        </ScrollView>

        <View style={s.footer}>
          <T variant="meta" style={{ textAlign: 'center' }}>
            {summary}
          </T>
          <Button label="Done" onPress={() => onDone({ start, end: start + hours * 3600_000 })} />
        </View>
      </View>
    </Modal>
  );
}

export const rangeLabel = (r: Range) =>
  `${new Date(r.start).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} · ${new Date(r.start).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}–${new Date(r.end).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;

export const nextEvening = () => {
  const d = new Date();
  d.setHours(18, 0, 0, 0);
  if (d.getTime() < Date.now()) d.setTime(d.getTime() + DAY);
  return { start: d.getTime(), end: d.getTime() + 3 * 3600_000 };
};

const s = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: color.scrim },
  sheet: { backgroundColor: color.bg, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingHorizontal: space.xl, paddingTop: space.sm, maxHeight: '88%' },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: color.border, marginBottom: space.md },
  monthHead: { flexDirection: 'row', alignItems: 'center' },
  nav: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: color.surface },
  week: { flexDirection: 'row' },
  weekDay: { flex: 1, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: space.xs },
  cell: { width: `${100 / 7}%`, aspectRatio: 1, padding: 3 },
  dayBtn: { flex: 1, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  today: { borderWidth: 1.5, borderColor: color.accent },
  daySel: { backgroundColor: color.accent },
  dayText: { fontFamily: font.bodyMedium, fontSize: 16, color: color.ink, fontVariant: ['tabular-nums'] },
  times: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  time: { width: '23.5%', height: 38, borderRadius: 10, backgroundColor: color.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: color.borderSubtle, alignItems: 'center', justifyContent: 'center' },
  timeSel: { backgroundColor: color.accent, borderColor: color.accent },
  timeText: { fontFamily: font.bodyMedium, fontSize: 14, color: color.ink, fontVariant: ['tabular-nums'] },
  seg: { flexDirection: 'row', backgroundColor: color.chip, borderRadius: 10, padding: 2 },
  segItem: { flex: 1, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: color.surface, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  footer: { gap: space.sm, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.borderSubtle, marginTop: space.md },
});
