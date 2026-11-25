import { Stack } from 'expo-router';

import { stackHeader } from '@/theme/platform';

export default function HomeStack() {
  return (
    <Stack screenOptions={stackHeader}>
      <Stack.Screen name="index" options={{ title: 'Events', headerLargeTitleEnabled: true }} />
      <Stack.Screen name="event/[id]/index" options={{ title: '' }} />
      <Stack.Screen name="event/[id]/goal" options={{ title: 'Your goal' }} />
      <Stack.Screen name="event/find" options={{ title: 'Find an event' }} />
      <Stack.Screen name="promises" options={{ title: 'Promises' }} />
      <Stack.Screen name="conversation/[id]/index" options={{ title: '' }} />
      <Stack.Screen name="conversation/[id]/transcript" options={{ title: 'Transcript' }} />
      <Stack.Screen name="conversation/[id]/followup" options={{ title: 'Follow-up' }} />
      <Stack.Screen name="conversation/[id]/move" options={{ title: 'Move to event' }} />
    </Stack>
  );
}
