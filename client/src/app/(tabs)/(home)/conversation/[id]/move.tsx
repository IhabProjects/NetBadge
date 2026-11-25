import { router, useLocalSearchParams } from 'expo-router';
import { CalendarDays, Check, CircleOff } from 'lucide-react-native';
import { ScrollView, StyleSheet, View } from 'react-native';

import { ListGroup, ListRow, T } from '@/components/ui';
import { api } from '@/data/api';
import { eventTitle } from '@/data/events';
import { useStore } from '@/data/store';
import { color, icon, layout, space } from '@/theme';
import { haptic } from '@/theme/platform';

/** Move a conversation to another event (the auto grouping got it wrong). */
export default function Move() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { events, get, refresh, showToast } = useStore();
  const c = get(id);

  const move = async (eventId: string | null) => {
    haptic.tap();
    try {
      await api.moveConversation(id, eventId);
      await refresh();
      router.back();
    } catch {
      showToast({ message: 'Could not move it. Try again.' });
    }
  };

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content}>
      <T variant="meta" style={{ marginBottom: space.lg }}>
        Pick the event this conversation happened at. Ranking and follow-ups use that event’s goal.
      </T>
      <ListGroup>
        {events.map((e) => (
          <ListRow
            key={e.id}
            icon={<CalendarDays size={22} strokeWidth={icon.stroke} color={color.ink} />}
            title={eventTitle(e)}
            subtitle={new Date(e.startsAt).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}
            right={c?.eventId === e.id ? <Check size={20} strokeWidth={2} color={color.accent} /> : undefined}
            onPress={() => void move(e.id)}
          />
        ))}
        <ListRow icon={<CircleOff size={22} strokeWidth={icon.stroke} color={color.ink} />} title="No event" onPress={() => void move(null)} />
      </ListGroup>
      <View />
    </ScrollView>
  );
}

const s = StyleSheet.create({ content: { paddingHorizontal: layout.screenPaddingX, paddingTop: space.sm, paddingBottom: space.xxxl } });
