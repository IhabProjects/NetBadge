import { Stack } from 'expo-router';

import { stackHeader } from '@/theme/platform';

export default function YouStack() {
  return (
    <Stack screenOptions={stackHeader}>
      <Stack.Screen name="index" options={{ title: 'You', headerLargeTitleEnabled: true }} />
    </Stack>
  );
}
