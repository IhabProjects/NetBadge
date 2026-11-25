import { Stack } from 'expo-router';

import { stackHeader } from '@/theme/platform';

export default function AskStack() {
  return (
    <Stack screenOptions={stackHeader}>
      <Stack.Screen name="index" options={{ title: 'Ask', headerLargeTitleEnabled: true }} />
    </Stack>
  );
}
