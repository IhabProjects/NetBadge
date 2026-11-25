import { Stack } from 'expo-router';

import { stackHeader } from '@/theme/platform';

export default function HomeStack() {
  return (
    <Stack screenOptions={stackHeader}>
      <Stack.Screen name="index" options={{ title: 'Conversations', headerLargeTitleEnabled: true }} />
      <Stack.Screen name="conversation/[id]/index" options={{ title: '' }} />
      <Stack.Screen name="conversation/[id]/transcript" options={{ title: 'Transcript' }} />
    </Stack>
  );
}
