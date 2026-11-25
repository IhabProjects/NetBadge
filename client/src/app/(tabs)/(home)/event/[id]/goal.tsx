import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { GOAL_OPTIONS, OptionList } from '@/components/Options';
import { Button, T } from '@/components/ui';
import { api } from '@/data/api';
import { useStore } from '@/data/store';
import { layout, space } from '@/theme';
import { haptic } from '@/theme/platform';

/** PRD: the user sets one goal per event; the ranking agent ranks against it. */
export default function Goal() {
  const { id, current } = useLocalSearchParams<{ id: string; current?: string }>();
  const { refresh, showToast } = useStore();
  const [goal, setGoal] = useState(current ?? '');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      await api.updateEvent(id, { goal });
      haptic.success();
      void refresh();
      router.back();
    } catch {
      showToast({ message: 'Could not save the goal. Try again.' });
      setSaving(false);
    }
  };

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content}>
      <T variant="meta" style={{ marginBottom: space.lg }}>
        NetBadge ranks the people you met at this event by how much they can help with this goal, and shows the words that explain why.
      </T>
      <OptionList options={GOAL_OPTIONS} value={goal ? [goal] : []} max={2} onChange={(v) => setGoal(v.filter((x) => x !== goal)[0] ?? '')} />
      <Button label="Save goal" onPress={() => void save()} loading={saving} disabled={!goal || goal === current} style={{ marginTop: space.xl }} />
    </ScrollView>
  );
}

const s = StyleSheet.create({ content: { paddingHorizontal: layout.screenPaddingX, paddingTop: space.md, paddingBottom: space.xxxl } });
