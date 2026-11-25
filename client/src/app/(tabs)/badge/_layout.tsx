import { Stack } from 'expo-router';

import { stackHeader } from '@/theme/platform';

export default function BadgeStack() {
  return (
    <Stack screenOptions={stackHeader}>
      <Stack.Screen name="index" options={{ title: 'Badge', headerLargeTitleEnabled: true }} />
      <Stack.Screen name="how-it-works" options={{ title: 'How consent works' }} />
    </Stack>
  );
}
