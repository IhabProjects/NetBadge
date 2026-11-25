import { router, Stack } from 'expo-router';
import { Compass } from 'lucide-react-native';
import { View } from 'react-native';

import { EmptyState } from '@/components/States';
import { color } from '@/theme';

export default function NotFound() {
  return (
    <>
      <Stack.Screen options={{ title: 'Not found', headerShown: false }} />
      <View style={{ flex: 1, justifyContent: 'center', backgroundColor: color.bg }}>
        <EmptyState
          Icon={Compass}
          title="This page does not exist"
          body="The link may be old, or the conversation was deleted."
          action={{ label: 'Go to conversations', onPress: () => router.replace('/') }}
        />
      </View>
    </>
  );
}
