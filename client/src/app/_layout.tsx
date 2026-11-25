import { Inter_400Regular, Inter_500Medium } from '@expo-google-fonts/inter';
import { Outfit_600SemiBold } from '@expo-google-fonts/outfit';
import { useFonts } from 'expo-font';
import { type ErrorBoundaryProps, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Snackbar } from '@/components/Snackbar';
import { ErrorState } from '@/components/States';
import { ProfileProvider, useProfile } from '@/data/profile';
import { BadgeProvider } from '@/badge/BadgeProvider';
import { StoreProvider, useStore } from '@/data/store';
import { color } from '@/theme';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({ Outfit_600SemiBold, Inter_400Regular, Inter_500Medium });

  useEffect(() => {
    if (loaded || error) SplashScreen.hideAsync();
  }, [loaded, error]);

  if (!loaded && !error) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: color.bg }}>
      <SafeAreaProvider>
        <ProfileProvider>
          <StoreProvider>
            <BadgeWithStore>
              <StatusBar style="dark" />
              <RootStack />
              <Snackbar />
            </BadgeWithStore>
          </StoreProvider>
        </ProfileProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function BadgeWithStore({ children }: { children: React.ReactNode }) {
  const { kickUploads } = useStore();
  return <BadgeProvider onQueued={kickUploads}>{children}</BadgeProvider>;
}

function RootStack() {
  const { profile, hydrated } = useProfile();
  if (!hydrated) return null;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg } }}>
      <Stack.Protected guard={profile.onboarded}>
        <Stack.Screen name="(tabs)" />
        {/* Recording flow: full-screen, no swipe-to-dismiss (a stray swipe must never end a recording). */}
        <Stack.Screen name="record" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
        <Stack.Screen
          name="consent/[id]"
          options={{ presentation: 'fullScreenModal', animation: 'fade', gestureEnabled: false }}
        />
      </Stack.Protected>
      <Stack.Screen name="onboarding" options={{ animation: 'fade', presentation: profile.onboarded ? 'modal' : 'card' }} />
    </Stack>
  );
}

/** Route-level crash screen (expo-router). Plain language, retry, no stack trace shown to users. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  if (__DEV__) console.error(error);
  return (
    <View style={{ flex: 1, justifyContent: 'center', backgroundColor: color.bg }}>
      <ErrorState title="This screen hit a problem" body="Your conversations are safe. Try again, or go back." onRetry={retry} />
    </View>
  );
}
